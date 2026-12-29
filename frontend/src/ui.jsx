// shadcn/ui-style primitives (copied-source convention, Tailwind + cva)
import {cva} from "class-variance-authority"; import {twMerge} from "tailwind-merge"
const button=cva("inline-flex h-9 items-center justify-center rounded-md px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-teal-700 disabled:opacity-50 cursor-pointer",{variants:{variant:{default:"bg-teal-800 text-white hover:bg-teal-900",outline:"border border-slate-300 bg-white hover:bg-slate-100"}},defaultVariants:{variant:"default"}})
export const Button=({variant,className,...p})=><button className={twMerge(button({variant}),className)} {...p}/>
export const Input=({className,...p})=><input className={twMerge("h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-teal-700",className)} {...p}/>
export const Card=({className,...p})=><div className={twMerge("rounded-xl border border-slate-200 bg-white p-4",className)} {...p}/>
const tone={completed:"bg-emerald-100 text-emerald-800",needs_review:"bg-amber-100 text-amber-900",failed:"bg-red-100 text-red-800",queued:"bg-slate-100 text-slate-700",processing:"bg-sky-100 text-sky-800"}
export const Badge=({status})=><span className={"shrink-0 rounded-full px-2 py-0.5 text-xs font-medium "+tone[status]}>{status.replace("_"," ")}</span>
