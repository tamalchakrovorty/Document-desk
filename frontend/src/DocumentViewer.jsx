import { useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { renderAsync } from "docx-preview";
import { Download, Maximize2, Minimize2, ZoomIn, ZoomOut, Scan, ChevronLeft, ChevronRight, FileText, FileSearch, Loader2 } from "lucide-react";
import { Card, Button, IconButton, cn } from "./ui";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

const iconLink =
  "inline-grid h-8 w-8 place-items-center rounded-[9px] text-slate-600 transition-colors duration-150 hover:bg-slate-100 hover:text-ink";

export default function DocumentViewer({ doc, file, loadingFile }) {
  const panelRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const docxRef = useRef(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [stage, setStage] = useState({ w: 0, h: 0 });

  const isPdf = file?.type === "application/pdf" || /\.pdf$/i.test(doc?.name || "");
  const isTiff = /\.(tif|tiff)$/i.test(doc?.name || "");
  const isImage = !!file && file.type.startsWith("image/") && !isTiff && !isPdf;
  const isDocx = /\.docx$/i.test(doc?.name || "") || file?.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const isOther = !!file && !isPdf && !isImage && !isDocx;

  const [pdf, setPdf] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [imgDims, setImgDims] = useState(null);
  const [docxLoading, setDocxLoading] = useState(false);
  const [docxError, setDocxError] = useState("");
  const [docxPageW, setDocxPageW] = useState(816);

  // Fullscreen state
  useEffect(() => {
    const h = () => setFullscreen(document.fullscreenElement === panelRef.current);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else panelRef.current?.requestFullscreen?.().catch(() => {});
  };

  // Measure available stage area
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setStage({ w: r.width, h: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc?.id, file?.url]);

  // Load PDF when the file changes
  useEffect(() => {
    setPdf(null);
    setNumPages(0);
    setPage(1);
    setZoom(1);
    setPdfError("");
    if (!isPdf || !file?.url) { setPdfLoading(false); return; }
    let cancelled = false;
    let loaded = null;
    setPdfLoading(true);
    const task = pdfjsLib.getDocument({ url: file.url });
    task.promise
      .then((d) => {
        if (cancelled) { d.destroy(); return; }
        loaded = d;
        setPdf(d);
        setNumPages(d.numPages);
        setPdfLoading(false);
      })
      .catch(() => {
        if (!cancelled) { setPdfError("Unable to load this PDF preview. You can still download the original."); setPdfLoading(false); }
      });
    return () => { cancelled = true; try { task.destroy(); } catch {} if (loaded) { try { loaded.destroy(); } catch {} } };
  }, [file?.url, isPdf]);

  // Reset image state
  useEffect(() => {
    setImgDims(null);
    setZoom(1);
  }, [file?.url]);

  // Render DOCX in the browser
  useEffect(() => {
    setDocxError("");
    setDocxLoading(false);
    if (!isDocx || !file?.url) return;
    let cancelled = false;
    setDocxLoading(true);
    (async () => {
      try {
        const buf = await (await fetch(file.url)).arrayBuffer();
        if (cancelled || !docxRef.current) return;
        docxRef.current.innerHTML = "";
        await renderAsync(buf, docxRef.current, null, {
          className: "docx",
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
          ignoreLastRenderedPageBreak: true,
          renderHeaders: true,
          renderFooters: true,
        });
        if (cancelled) return;
        const sec = docxRef.current.querySelector("section.docx");
        if (sec) {
          const z = parseFloat(docxRef.current.style.zoom) || 1;
          const w = sec.getBoundingClientRect().width / z;
          if (w > 100) setDocxPageW(w);
        }
      } catch {
        if (!cancelled) setDocxError("Unable to preview this Word document. Showing the extracted text instead.");
      } finally {
        if (!cancelled) setDocxLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (docxRef.current) docxRef.current.innerHTML = "";
    };
  }, [file?.url, isDocx]);

  // Render current PDF page
  useEffect(() => {
    if (!pdf || !stage.w || !stage.h) return;
    let cancelled = false;
    let renderTask = null;
    (async () => {
      try {
        const p = await pdf.getPage(page);
        if (cancelled) return;
        const base = p.getViewport({ scale: 1 });
        const fit = Math.min((stage.w - 40) / base.width, (stage.h - 92) / base.height);
        const scale = Math.max(0.1, fit * zoom);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vp = p.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.max(1, Math.floor(vp.width * dpr));
        canvas.height = Math.max(1, Math.floor(vp.height * dpr));
        canvas.style.width = `${Math.floor(vp.width)}px`;
        canvas.style.height = `${Math.floor(vp.height)}px`;
        const ctx = canvas.getContext("2d");
        renderTask = p.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
        await renderTask.promise;
      } catch (e) {
        if (!cancelled && e?.name !== "RenderingCancelledException") setPdfError("Unable to render this page.");
      }
    })();
    return () => { cancelled = true; if (renderTask) { try { renderTask.cancel(); } catch {} } };
  }, [pdf, page, zoom, stage.w, stage.h]);

  const fitDims = (() => {
    if (!imgDims || !stage.w || !stage.h) return null;
    const fit = Math.min((stage.w - 40) / imgDims.w, (stage.h - 92) / imgDims.h);
    const s = Math.max(0.05, fit * zoom);
    return { w: Math.floor(imgDims.w * s), h: Math.floor(imgDims.h * s) };
  })();

  // Fit the Word page to the viewer width; zoom multiplies the fit scale
  const docxFit = stage.w ? Math.max(0.25, Math.min(1, (stage.w - 48) / docxPageW)) : 1;
  const docxZoom = +(docxFit * zoom).toFixed(3);
  const displayZoom = isDocx ? docxZoom : zoom;

  const downloadOriginal = () => {
    if (!file?.url) return;
    const a = document.createElement("a");
    a.href = file.url;
    a.download = doc.name;
    a.click();
  };

  const showToolbar = (isPdf && pdf) || (isImage && imgDims) || (isDocx && !docxLoading && !docxError);

  return (
    <Card
      ref={panelRef}
      className={cn("flex min-h-0 flex-1 flex-col overflow-hidden", fullscreen && "rounded-none border-0")}
    >
      {!doc ? (
        <div className="grid min-h-0 flex-1 place-items-center p-6">
          <div className="max-w-xs text-center">
            <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-brand-light text-brand">
              <FileSearch size={26} strokeWidth={1.8} />
            </span>
            <h2 className="text-base font-semibold text-ink">No document selected</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">Choose a document from the list or upload a new one to preview it and review the extracted details.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
            <h2 className="truncate text-[15px] font-semibold text-ink" title={doc.name}>{doc.name}</h2>
            <div className="flex shrink-0 items-center gap-1">
              {file?.url ? (
                <a href={file.url} download={doc.name} title="Download original" aria-label="Download original" className={iconLink}>
                  <Download size={17} />
                </a>
              ) : (
                <span title="Download original" aria-label="Download original" aria-disabled="true" className={cn(iconLink, "pointer-events-none opacity-40")}>
                  <Download size={17} />
                </span>
              )}
              <IconButton size="iconSm" aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"} title={fullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={toggleFullscreen}>
                {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </IconButton>
            </div>
          </div>

          <div ref={stageRef} className="scroll-thin relative min-h-0 flex-1 overflow-auto bg-slate-100/80">
            {loadingFile && !file && (
              <div className="absolute inset-0 z-10 grid place-items-center">
                <div className="flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm text-muted shadow-card">
                  <Loader2 size={16} className="animate-spin text-brand" /> Loading preview…
                </div>
              </div>
            )}

            {file && isPdf && (
              <>
                {pdfLoading && (
                  <div className="absolute inset-0 z-10 grid place-items-center">
                    <div className="flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm text-muted shadow-card">
                      <Loader2 size={16} className="animate-spin text-brand" /> Loading PDF…
                    </div>
                  </div>
                )}
                {pdfError && (
                  <div className="absolute inset-0 z-10 grid place-items-center p-6">
                    <div className="max-w-sm rounded-xl border border-red-200 bg-white p-4 text-center text-sm text-red-700 shadow-card">{pdfError}</div>
                  </div>
                )}
                {pdf && (
                  <div className="flex min-h-full w-max min-w-full items-center justify-center p-5 pb-20">
                    <div className="shrink-0 bg-white shadow-float ring-1 ring-slate-200/70">
                      <canvas ref={canvasRef} className="block" aria-label={`Page ${page} of ${doc.name}`} />
                    </div>
                  </div>
                )}
              </>
            )}

            {file && isImage && (
              <div className="flex min-h-full w-max min-w-full items-center justify-center p-5 pb-20">
                <img
                  key={file.url}
                  src={file.url}
                  alt={doc.name}
                  draggable={false}
                  onLoad={(e) => setImgDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                  onError={() => setPdfError("Unable to load this image.")}
                  style={fitDims ? { width: `${fitDims.w}px`, height: `${fitDims.h}px` } : { maxWidth: "100%", maxHeight: "60vh" }}
                  className={cn("block shrink-0 bg-white object-contain shadow-float ring-1 ring-slate-200/70 transition-opacity duration-150", imgDims ? "opacity-100" : "opacity-0")}
                />
                {!imgDims && (
                  <div className="absolute inset-0 grid place-items-center">
                    <div className="flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm text-muted shadow-card">
                      <Loader2 size={16} className="animate-spin text-brand" /> Loading image…
                    </div>
                  </div>
                )}
              </div>
            )}

            {file && isDocx && (
              <div className="flex min-h-full w-full justify-center p-4 pb-20">
                <div className="relative shrink-0" style={{ width: `${Math.round(docxPageW * docxZoom)}px` }}>
                  {docxLoading && (
                    <div className="absolute inset-0 z-10 grid place-items-center">
                      <div className="flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm text-muted shadow-card">
                        <Loader2 size={16} className="animate-spin text-brand" /> Loading document…
                      </div>
                    </div>
                  )}
                  <div
                    ref={docxRef}
                    className={cn("docx-preview-host", (docxLoading || docxError) && "hidden")}
                    style={{ zoom: docxZoom, width: `${docxPageW}px` }}
                  />
                  {docxError && (
                    <div className="w-full rounded-[14px] border border-line bg-white p-4 shadow-card">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
                          <FileText size={18} className="shrink-0 text-brand" />
                          <span className="truncate">{doc.name}</span>
                        </div>
                        <Button variant="outline" size="sm" onClick={downloadOriginal}>
                          <Download size={14} /> Download
                        </Button>
                      </div>
                      <p className="mb-2 text-xs text-muted">{docxError}</p>
                      <pre className="scroll-thin max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-700">{doc.text || "No text extracted."}</pre>
                    </div>
                  )}
                </div>
              </div>
            )}

            {file && isOther && (
              <div className="flex h-full items-start justify-center overflow-auto p-5">
                <div className="w-full max-w-3xl rounded-[14px] border border-line bg-white p-4 shadow-card">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
                      <FileText size={18} className="shrink-0 text-brand" />
                      <span className="truncate">{doc.name}</span>
                    </div>
                    <Button variant="outline" size="sm" onClick={downloadOriginal}>
                      <Download size={14} /> Download
                    </Button>
                  </div>
                  <p className="mb-2 text-xs text-muted">Inline preview isn’t available for this file type — showing the extracted text instead.</p>
                  <pre className="scroll-thin max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-700">{doc.text || "No text extracted."}</pre>
                </div>
              </div>
            )}

            {!file && !loadingFile && (
              <div className="grid h-full place-items-center p-6 text-sm text-muted">Original file unavailable.</div>
            )}

            {showToolbar && (
              <div className="absolute bottom-3 left-1/2 z-20 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-full border border-line bg-white px-2 py-1.5 shadow-float">
                <IconButton size="iconSm" aria-label="Zoom out" title="Zoom out" onClick={() => setZoom((z) => Math.max(0.25, +(z / 1.15).toFixed(3)))}>
                  <ZoomOut size={16} />
                </IconButton>
                <span className="w-11 text-center text-xs font-medium tabular-nums text-slate-600">{Math.round(displayZoom * 100)}%</span>
                <IconButton size="iconSm" aria-label="Zoom in" title="Zoom in" onClick={() => setZoom((z) => Math.min(4, +(z * 1.15).toFixed(3)))}>
                  <ZoomIn size={16} />
                </IconButton>
                <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
                <IconButton size="iconSm" aria-label="Fit to screen" title="Fit to screen" onClick={() => setZoom(1)}>
                  <Scan size={16} />
                </IconButton>
                {isPdf && (
                  <>
                    <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
                    <IconButton size="iconSm" aria-label="Previous page" title="Previous page" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                      <ChevronLeft size={17} />
                    </IconButton>
                    <span className="whitespace-nowrap px-1 text-xs font-medium tabular-nums text-slate-600" aria-live="polite">{page} / {numPages || 1}</span>
                    <IconButton size="iconSm" aria-label="Next page" title="Next page" disabled={page >= numPages} onClick={() => setPage((p) => Math.min(numPages, p + 1))}>
                      <ChevronRight size={17} />
                    </IconButton>
                  </>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
