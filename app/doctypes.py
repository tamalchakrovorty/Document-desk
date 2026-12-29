"""Document type taxonomy: 6 categories and their document types, fields and tables.

Derived from the business-document taxonomy spreadsheet. The frontend reads the same
schema through GET /doctypes, so adding a type here automatically updates extraction,
validation and the details form.
"""

import re


def F(label, kind="text", placeholder=None):
    d = {"label": label, "type": kind}
    if placeholder:
        d["placeholder"] = placeholder
    return d

LINE_ITEMS = [{"key": "description", "label": "Description", "type": "text"},
              {"key": "quantity", "label": "Qty", "type": "number"},
              {"key": "unit_price", "label": "Unit price", "type": "number"},
              {"key": "amount", "label": "Amount", "type": "number"}]
TASKS = [{"key": "task", "label": "Task", "type": "text"},
         {"key": "owner", "label": "Owner", "type": "text"},
         {"key": "start_date", "label": "Start", "type": "text"},
         {"key": "due_date", "label": "Due", "type": "text"},
         {"key": "status", "label": "Status", "type": "text"}]
TRANSACTIONS = [{"key": "date", "label": "Date", "type": "text"},
                {"key": "description", "label": "Description", "type": "text"},
                {"key": "withdrawal", "label": "Withdrawal", "type": "number"},
                {"key": "deposit", "label": "Deposit", "type": "number"},
                {"key": "balance", "label": "Balance", "type": "number"}]
INVENTORY = [{"key": "item", "label": "Item", "type": "text"},
             {"key": "quantity", "label": "Qty", "type": "number"},
             {"key": "unit", "label": "Unit", "type": "text"},
             {"key": "notes", "label": "Notes", "type": "text"}]
CATALOG_ITEMS = [{"key": "description", "label": "Product", "type": "text"},
                 {"key": "sku", "label": "SKU", "type": "text"},
                 {"key": "price", "label": "Price", "type": "number"}]


def line_table(key="line_items", columns=None):
    return {"key": key, "title": "Line items", "columns": columns or LINE_ITEMS}


def T(label, category, keywords, sections, fields, required=(), numeric=(), tables=(), summary=(),
      identifier=None):
    return {
        "label": label, "category": category, "keywords": keywords,
        "sections": [{"title": t, "fields": fs} for t, fs in sections],
        "fields": fields, "required": list(required), "numeric": list(numeric),
        "tables": list(tables), "summary": list(summary), "identifier": identifier,
    }


META = {"title": F("Title / subject"), "date": F("Document date", "date"),
        "reference_number": F("Reference number"), "currency": F("Currency", placeholder="e.g. USD"),
        "status": F("Status")}

COMMON_SECTION = ("Document information", ["title", "date", "reference_number", "currency", "status"])

INVOICE_FIELDS = {
    "document_type": F("Document type", "select"),
    "invoice_number": F("Invoice number"), "invoice_date": F("Invoice date", "date"),
    "due_date": F("Due date", "date"),
    "supplier_name": F("Supplier name"), "customer_name": F("Customer name"),
    "currency": F("Currency", placeholder="e.g. USD"),
    "subtotal": F("Subtotal", "number"), "tax": F("Tax", "number"),
    "discount": F("Discount", "number"), "shipping": F("Shipping", "number"),
    "total": F("Grand total", "number"), "amount_due": F("Amount due", "number"),
}
RECEIPT_FIELDS = {**INVOICE_FIELDS, "invoice_number": F("Receipt number")}

TYPES = {}

# ---------------------------------------------------------------- Financial & Accounting
TYPES["invoice"] = T(
    "Invoice", "financial",
    ["invoice", "bill to", "inv no", "ইনভয়েস", "চালান"],
    [("Document information", ["document_type", "invoice_number", "invoice_date", "due_date", "currency"]),
     ("Supplier & customer", ["supplier_name", "supplier_bin", "customer_name", "customer_bin"]),
     ("Line items", [])],
    {**INVOICE_FIELDS, "supplier_bin": F("Supplier BIN"), "customer_bin": F("Customer BIN")},
    required=["invoice_date", "supplier_name", "customer_name", "total", "currency"],
    numeric=["subtotal", "tax", "discount", "shipping", "total", "amount_due"],
    tables=[line_table()], summary=["subtotal", "tax", "discount", "shipping", "total", "amount_due"],
    identifier="invoice_number")
TYPES["receipt"] = T(
    "Receipt", "financial",
    ["receipt", "cash memo", "রশিদ", "রসিদ", "ক্যাশ মেমো"],
    [("Document information", ["document_type", "invoice_number", "invoice_date", "due_date", "currency"]),
     ("Supplier & customer", ["supplier_name", "customer_name"]),
     ("Line items", [])],
    RECEIPT_FIELDS,
    required=["invoice_date", "supplier_name", "total", "currency"],
    numeric=["subtotal", "tax", "discount", "shipping", "total", "amount_due"],
    tables=[line_table()], summary=["subtotal", "tax", "discount", "shipping", "total", "amount_due"],
    identifier="invoice_number")
TYPES["purchase_order"] = T(
    "Purchase Order", "financial",
    ["purchase order", "p.o.", "po number", "ক্রয় আদেশ"],
    [("Document information", ["po_number", "date", "due_date", "delivery_date", "currency"]),
     ("Parties", ["supplier_name", "buyer_name"]),
     ("Terms", ["payment_terms"]),
     ("Line items", [])],
    {"po_number": F("PO number"), "date": F("Order date", "date"),
     "due_date": F("Due date", "date"),
     "delivery_date": F("Delivery date", "date"), "currency": F("Currency"),
     "supplier_name": F("Supplier"), "buyer_name": F("Buyer"),
     "payment_terms": F("Payment terms"),
     "subtotal": F("Subtotal", "number"), "tax": F("Tax", "number"),
     "discount": F("Discount", "number"), "shipping": F("Shipping", "number"),
     "total": F("Grand total", "number"), "amount_due": F("Amount due", "number")},
    required=["po_number", "date", "supplier_name", "total"],
    numeric=["subtotal", "tax", "discount", "shipping", "total", "amount_due"],
    tables=[line_table()], summary=["subtotal", "tax", "discount", "shipping", "total", "amount_due"],
    identifier="po_number")
for _id, _label, _kw in (("debit_note", "Debit Note", ["debit note", "ডেবিট নোট"]),
                         ("credit_note", "Credit Note", ["credit note", "ক্রেডিট নোট"])):
    TYPES[_id] = T(
        _label, "financial", _kw,
        [("Document information", ["note_number", "date", "due_date", "currency"]),
         ("Parties", ["supplier_name", "customer_name"]),
         ("Details", ["reason"]),
         ("Line items", [])],
        {"note_number": F("Note number"), "date": F("Date", "date"),
         "due_date": F("Due date", "date"), "currency": F("Currency"),
         "supplier_name": F("Supplier"), "customer_name": F("Customer"), "reason": F("Reason", "textarea"),
         "subtotal": F("Subtotal", "number"), "tax": F("Tax", "number"),
         "total": F("Total", "number"), "amount_due": F("Amount due", "number")},
        required=["note_number", "date", "total"], numeric=["subtotal", "tax", "total", "amount_due"],
        tables=[line_table()], summary=["subtotal", "tax", "total", "amount_due"], identifier="note_number")
TYPES["voucher"] = T(
    "Voucher", "financial", ["voucher", "journal voucher", "ভাউচার"],
    [("Document information", ["voucher_number", "date", "currency"]),
     ("Entry", ["account_name", "description", "amount"])],
    {"voucher_number": F("Voucher number"), "date": F("Date", "date"), "currency": F("Currency"),
     "account_name": F("Account"), "description": F("Description", "textarea"),
     "amount": F("Amount", "number")},
    required=["voucher_number", "date", "amount"], numeric=["amount"],
    summary=["amount"], identifier="voucher_number")
TYPES["bank_statement"] = T(
    "Bank Statement", "financial", ["bank statement", "account statement", "statement of account",
                                    "balance forward", "withdraw", "deposit", "account no", "ব্যাংক স্টেটমেন্ট"],
    [("Account information", ["account_holder", "bank_name", "account_number", "statement_period", "currency"]),
     ("Balances", ["opening_balance", "closing_balance"]),
     ("Transactions", [])],
    {"account_holder": F("Account holder"), "bank_name": F("Bank name"),
     "account_number": F("Account number"), "statement_period": F("Statement period"),
     "currency": F("Currency"), "opening_balance": F("Opening balance", "number"),
     "closing_balance": F("Closing balance", "number")},
    required=["bank_name"],
    numeric=["opening_balance", "closing_balance"],
    tables=[{"key": "transactions", "title": "Transactions", "columns": TRANSACTIONS}],
    summary=["opening_balance", "closing_balance"], identifier="account_number")
TYPES["balance_sheet"] = T(
    "Balance Sheet", "financial", ["balance sheet", "statement of financial position", "উদ্বৃত্তপত্র"],
    [("Document information", ["company_name", "as_of_date", "currency"]),
     ("Summary", ["total_assets", "total_liabilities", "total_equity"])],
    {"company_name": F("Company name"), "as_of_date": F("As of date", "date"),
     "currency": F("Currency"), "total_assets": F("Total assets", "number"),
     "total_liabilities": F("Total liabilities", "number"), "total_equity": F("Total equity", "number")},
    required=["company_name", "as_of_date", "total_assets"],
    numeric=["total_assets", "total_liabilities", "total_equity"],
    summary=["total_assets", "total_liabilities", "total_equity"], identifier="company_name")
TYPES["profit_loss"] = T(
    "Profit & Loss Statement", "financial", ["profit and loss", "profit & loss", "p&l", "income statement", "লাভ-ক্ষতি"],
    [("Document information", ["company_name", "period", "currency"]),
     ("Results", ["revenue", "cost_of_goods_sold", "gross_profit", "expenses", "net_profit"])],
    {"company_name": F("Company name"), "period": F("Period"),
     "currency": F("Currency"), "revenue": F("Revenue", "number"),
     "cost_of_goods_sold": F("Cost of goods sold", "number"), "gross_profit": F("Gross profit", "number"),
     "expenses": F("Expenses", "number"), "net_profit": F("Net profit", "number")},
    required=["company_name", "period", "net_profit"],
    numeric=["revenue", "cost_of_goods_sold", "gross_profit", "expenses", "net_profit"],
    summary=["revenue", "cost_of_goods_sold", "gross_profit", "expenses", "net_profit"],
    identifier="company_name")
TYPES["tax_filing"] = T(
    "Tax Filing", "financial", ["tax return", "tax filing", "vat return", "কর রিটার্ন", "ভ্যাট রিটার্ন"],
    [("Taxpayer", ["taxpayer_name", "tax_id", "tax_period", "filing_date", "due_date"]),
     ("Filing details", ["tax_type", "taxable_amount", "tax_amount", "currency"])],
    {"taxpayer_name": F("Taxpayer name"), "tax_id": F("Tax ID"), "tax_period": F("Tax period"),
     "filing_date": F("Filing date", "date"), "due_date": F("Due date", "date"), "tax_type": F("Tax type"),
     "taxable_amount": F("Taxable amount", "number"), "tax_amount": F("Tax amount", "number"),
     "currency": F("Currency")},
    required=["taxpayer_name", "tax_period", "tax_amount"],
    numeric=["taxable_amount", "tax_amount"], summary=["taxable_amount", "tax_amount"],
    identifier="tax_id")

# ---------------------------------------------------------------- Legal & Compliance
TYPES["incorporation_certificate"] = T(
    "Incorporation Certificate", "legal", ["certificate of incorporation", "incorporation", "নিবন্ধন সনদ"],
    [("Document information", ["company_name", "registration_number", "incorporation_date", "jurisdiction", "issuing_authority", "status"])],
    {"company_name": F("Company name"), "registration_number": F("Registration number"),
     "incorporation_date": F("Incorporation date", "date"), "jurisdiction": F("Jurisdiction"),
     "issuing_authority": F("Issuing authority"), "status": F("Status")},
    required=["company_name", "registration_number"], identifier="registration_number")
TYPES["trade_license"] = T(
    "Trade License", "legal", ["trade license", "trade licence", "business license", "ট্রেড লাইসেন্স"],
    [("Document information", ["business_name", "license_number", "license_type", "issue_date", "expiry_date", "issuing_authority"])],
    {"business_name": F("Business name"), "license_number": F("License number"),
     "license_type": F("License type"), "issue_date": F("Issue date", "date"),
     "expiry_date": F("Expiry date", "date"), "issuing_authority": F("Issuing authority")},
    required=["business_name", "license_number", "expiry_date"], identifier="license_number")
TYPES["nda"] = T(
    "Non-Disclosure Agreement (NDA)", "legal", ["non-disclosure", "non disclosure", "nda", "গোপনীয়তা চুক্তি"],
    [("Document information", ["title", "date", "reference_number"]),
     ("Parties", ["party_a", "party_b"]),
     ("Terms", ["effective_date", "term", "jurisdiction"])],
    {"title": F("Title / subject"), "date": F("Document date", "date"),
     "reference_number": F("Reference number"), "party_a": F("Party A"), "party_b": F("Party B"),
     "effective_date": F("Effective date", "date"), "term": F("Term"), "jurisdiction": F("Jurisdiction")},
    required=["title", "party_a", "party_b"], identifier="reference_number")
TYPES["contract"] = T(
    "Contract / Agreement", "legal", ["contract", "agreement", "চুক্তি", "চুক্তিপত্র"],
    [("Document information", ["title", "contract_number", "date", "value", "currency"]),
     ("Parties", ["party_a", "party_b"]),
     ("Terms", ["effective_date", "expiry_date", "governing_law"])],
    {"title": F("Title / subject"), "contract_number": F("Contract number"),
     "date": F("Document date", "date"), "value": F("Contract value", "number"),
     "currency": F("Currency"), "party_a": F("Party A"), "party_b": F("Party B"),
     "effective_date": F("Effective date", "date"), "expiry_date": F("Expiry date", "date"),
     "governing_law": F("Governing law")},
    required=["title", "party_a", "party_b"], numeric=["value"], summary=["value"],
    identifier="contract_number")
TYPES["lease"] = T(
    "Lease Agreement", "legal", ["lease", "rental agreement", "tenancy", "ভাড়া চুক্তি"],
    [("Document information", ["title", "lease_number", "date", "rent", "currency"]),
     ("Parties", ["landlord", "tenant"]),
     ("Property & term", ["property_address", "start_date", "end_date"])],
    {"title": F("Title / subject"), "lease_number": F("Lease number"),
     "date": F("Document date", "date"), "rent": F("Rent", "number"), "currency": F("Currency"),
     "landlord": F("Landlord"), "tenant": F("Tenant"), "property_address": F("Property address", "textarea"),
     "start_date": F("Start date", "date"), "end_date": F("End date", "date")},
    required=["title", "landlord", "tenant", "rent"], numeric=["rent"], summary=["rent"],
    identifier="lease_number")
TYPES["board_resolution"] = T(
    "Board Resolution", "legal", ["board resolution", "resolution of the board", "পর্ষদ প্রস্তাব"],
    [("Document information", ["title", "resolution_number", "date", "company_name"]),
     ("Content", ["attendees", "resolution_text"])],
    {"title": F("Title / subject"), "resolution_number": F("Resolution number"),
     "date": F("Date", "date"), "company_name": F("Company name"),
     "attendees": F("Attendees", "textarea"), "resolution_text": F("Resolution text", "textarea")},
    required=["title", "company_name", "date"], identifier="resolution_number")
TYPES["privacy_policy"] = T(
    "Privacy Policy", "legal", ["privacy policy", "data protection policy", "গোপনীয়তা নীতি"],
    [("Document information", ["title", "organization", "effective_date", "version", "jurisdiction", "contact_email"])],
    {"title": F("Title / subject"), "organization": F("Organization"),
     "effective_date": F("Effective date", "date"), "version": F("Version"),
     "jurisdiction": F("Jurisdiction"), "contact_email": F("Contact email")},
    required=["title", "organization"], identifier="title")

# ---------------------------------------------------------------- Sales & Marketing
TYPES["quotation"] = T(
    "Quotation", "sales", ["quotation", "quote", "price quote", "দরপ্রস্তাব"],
    [("Document information", ["quote_number", "date", "valid_until", "currency"]),
     ("Parties", ["supplier_name", "customer_name"]),
     ("Line items", [])],
    {"quote_number": F("Quote number"), "date": F("Date", "date"), "valid_until": F("Valid until", "date"),
     "currency": F("Currency"), "supplier_name": F("Supplier"), "customer_name": F("Customer"),
     "subtotal": F("Subtotal", "number"), "tax": F("Tax", "number"),
     "discount": F("Discount", "number"), "total": F("Total", "number")},
    required=["quote_number", "date", "customer_name", "total"],
    numeric=["subtotal", "tax", "discount", "total"],
    tables=[line_table()], summary=["subtotal", "tax", "discount", "total"], identifier="quote_number")
TYPES["proposal"] = T(
    "Proposal", "sales", ["proposal", "business proposal", "প্রস্তাবনা"],
    [("Document information", ["title", "date", "prepared_for", "prepared_by", "valid_until", "budget", "currency"]),
     ("Overview", ["summary"])],
    {"title": F("Title / subject"), "date": F("Date", "date"), "prepared_for": F("Prepared for"),
     "prepared_by": F("Prepared by"), "valid_until": F("Valid until", "date"),
     "budget": F("Budget", "number"), "currency": F("Currency"), "summary": F("Summary", "textarea")},
    required=["title", "prepared_for"], numeric=["budget"], summary=["budget"],
    identifier="title")
TYPES["pitch_deck"] = T(
    "Pitch Deck", "sales", ["pitch deck", "investor deck", "presentation", "পিচ ডেক"],
    [("Document information", ["title", "date", "company_name", "presenter", "audience", "slide_count"])],
    {"title": F("Title / subject"), "date": F("Date", "date"), "company_name": F("Company name"),
     "presenter": F("Presenter"), "audience": F("Audience"), "slide_count": F("Slide count", "number")},
    required=["title", "company_name"], numeric=["slide_count"], identifier="title")
TYPES["brochure"] = T(
    "Brochure", "sales", ["brochure", "flyer", "leaflet", "ব্রোশিওর"],
    [("Document information", ["title", "organization", "date", "product_name", "contact_info"])],
    {"title": F("Title / subject"), "organization": F("Organization"),
     "date": F("Date", "date"), "product_name": F("Product / service"),
     "contact_info": F("Contact info", "textarea")},
    required=["title"], identifier="title")
TYPES["catalog"] = T(
    "Catalog", "sales", ["catalog", "catalogue", "product list", "ক্যাটালগ"],
    [("Document information", ["title", "organization", "date", "currency", "product_count"]),
     ("Products", [])],
    {"title": F("Title / subject"), "organization": F("Organization"),
     "date": F("Date", "date"), "currency": F("Currency"),
     "product_count": F("Product count", "number")},
    required=["title"], numeric=["product_count"],
    tables=[{"key": "line_items", "title": "Products", "columns": CATALOG_ITEMS}],
    identifier="title")
TYPES["case_study"] = T(
    "Case Study", "sales", ["case study", "success story", "কেস স্টাডি"],
    [("Document information", ["title", "date", "company_name", "client_name", "industry"]),
     ("Overview", ["summary"])],
    {"title": F("Title / subject"), "date": F("Date", "date"), "company_name": F("Company name"),
     "client_name": F("Client name"), "industry": F("Industry"), "summary": F("Summary", "textarea")},
    required=["title", "client_name"], identifier="title")

# ---------------------------------------------------------------- Operations & SOPs
TYPES["sop"] = T(
    "Standard Operating Procedure (SOP)", "operations", ["standard operating procedure", "sop", "এসওপি"],
    [("Document information", ["title", "sop_number", "date", "department", "owner", "version"]),
     ("Content", ["purpose"])],
    {"title": F("Title / subject"), "sop_number": F("SOP number"), "date": F("Date", "date"),
     "department": F("Department"), "owner": F("Owner"), "version": F("Version"),
     "purpose": F("Purpose", "textarea")},
    required=["title", "sop_number"], identifier="sop_number")
TYPES["manual"] = T(
    "Manual", "operations", ["manual", "user manual", "handbook", "ম্যানুয়াল"],
    [("Document information", ["title", "manual_number", "date", "department", "version"]),
     ("Content", ["scope"])],
    {"title": F("Title / subject"), "manual_number": F("Manual number"),
     "date": F("Date", "date"), "department": F("Department"), "version": F("Version"),
     "scope": F("Scope", "textarea")},
    required=["title"], identifier="manual_number")
TYPES["work_instruction"] = T(
    "Work Instruction", "operations", ["work instruction", "instruction", "কার্য নির্দেশনা"],
    [("Document information", ["title", "instruction_number", "date", "department", "owner", "revision"])],
    {"title": F("Title / subject"), "instruction_number": F("Instruction number"),
     "date": F("Date", "date"), "department": F("Department"), "owner": F("Owner"),
     "revision": F("Revision")},
    required=["title"], identifier="instruction_number")
TYPES["delivery_note"] = T(
    "Delivery Note", "operations", ["delivery note", "delivery challan", "dispatch note", "ডেলিভারি নোট"],
    [("Document information", ["delivery_number", "date", "currency"]),
     ("Parties & address", ["supplier_name", "customer_name", "delivery_address", "received_by"]),
     ("Items", [])],
    {"delivery_number": F("Delivery number"), "date": F("Date", "date"), "currency": F("Currency"),
     "supplier_name": F("Supplier"), "customer_name": F("Customer"),
     "delivery_address": F("Delivery address", "textarea"), "received_by": F("Received by")},
    required=["delivery_number", "date", "customer_name"],
    tables=[line_table()], identifier="delivery_number")
TYPES["inventory_log"] = T(
    "Inventory Log", "operations", ["inventory", "stock log", "stock register", "ইনভেন্টরি"],
    [("Document information", ["title", "date", "location", "prepared_by"]),
     ("Items", [])],
    {"title": F("Title / subject"), "date": F("Date", "date"),
     "location": F("Location"), "prepared_by": F("Prepared by")},
    required=["title"], tables=[{"key": "items", "title": "Items", "columns": INVENTORY}],
    identifier="title")
TYPES["diagram"] = T(
    "Diagram", "operations", ["diagram", "flowchart", "process map", "ডায়াগ্রাম"],
    [("Document information", ["title", "date", "author", "diagram_type", "description"])],
    {"title": F("Title / subject"), "date": F("Date", "date"), "author": F("Author"),
     "diagram_type": F("Diagram type"), "description": F("Description", "textarea")},
    required=["title"], identifier="title")

# ---------------------------------------------------------------- HR & Internal Governance
TYPES["offer_letter"] = T(
    "Offer Letter", "hr", ["offer letter", "job offer", "নিয়োগপত্র"],
    [("Document information", ["date", "reference_number", "employer", "candidate_name", "job_title", "salary", "currency", "start_date"])],
    {"date": F("Date", "date"), "reference_number": F("Reference number"),
     "employer": F("Employer"), "candidate_name": F("Candidate name"),
     "job_title": F("Job title"), "salary": F("Salary", "number"), "currency": F("Currency"),
     "start_date": F("Start date", "date")},
    required=["date", "employer", "candidate_name", "job_title"],
    numeric=["salary"], summary=["salary"], identifier="reference_number")
TYPES["employment_contract"] = T(
    "Employment Contract", "hr", ["employment contract", "employment agreement", "চাকরি চুক্তি"],
    [("Document information", ["title", "contract_number", "date", "employer", "employee_name", "job_title"]),
     ("Terms", ["start_date", "salary", "currency", "term"])],
    {"title": F("Title / subject"), "contract_number": F("Contract number"),
     "date": F("Date", "date"), "employer": F("Employer"), "employee_name": F("Employee name"),
     "job_title": F("Job title"), "start_date": F("Start date", "date"),
     "salary": F("Salary", "number"), "currency": F("Currency"), "term": F("Term")},
    required=["employer", "employee_name", "job_title"], numeric=["salary"], summary=["salary"],
    identifier="contract_number")
TYPES["handbook"] = T(
    "Employee Handbook", "hr", ["handbook", "employee handbook", "policy manual", "হ্যান্ডবুক"],
    [("Document information", ["title", "organization", "version", "effective_date", "department"]),
     ("Overview", ["summary"])],
    {"title": F("Title / subject"), "organization": F("Organization"), "version": F("Version"),
     "effective_date": F("Effective date", "date"), "department": F("Department"),
     "summary": F("Summary", "textarea")},
    required=["title", "organization"], identifier="title")
TYPES["appraisal"] = T(
    "Appraisal", "hr", ["appraisal", "performance review", "evaluation", "মূল্যায়ন"],
    [("Document information", ["employee_name", "reviewer_name", "review_period", "review_date", "rating"]),
     ("Feedback", ["strengths", "improvements"])],
    {"employee_name": F("Employee name"), "reviewer_name": F("Reviewer name"),
     "review_period": F("Review period"), "review_date": F("Review date", "date"),
     "rating": F("Rating"), "strengths": F("Strengths", "textarea"),
     "improvements": F("Areas to improve", "textarea")},
    required=["employee_name", "review_date"], identifier="employee_name")
TYPES["meeting_minutes"] = T(
    "Meeting Minutes", "hr", ["meeting minutes", "minutes of meeting", "meeting notes", "সভার কার্যবিবরণী"],
    [("Document information", ["title", "date", "meeting_number"]),
     ("Notes", ["attendees", "agenda", "decisions", "action_items"])],
    {"title": F("Title / subject"), "date": F("Date", "date"),
     "meeting_number": F("Meeting number"), "attendees": F("Attendees", "textarea"),
     "agenda": F("Agenda", "textarea"), "decisions": F("Decisions", "textarea"),
     "action_items": F("Action items", "textarea")},
    required=["title", "date"], identifier="meeting_number")
TYPES["memo"] = T(
    "Memo", "hr", ["memo", "memorandum", "স্মারকলিপি"],
    [("Document information", ["title", "memo_number", "date", "from_name", "to_name", "subject"]),
     ("Content", ["body"])],
    {"title": F("Title / subject"), "memo_number": F("Memo number"), "date": F("Date", "date"),
     "from_name": F("From"), "to_name": F("To"), "subject": F("Subject"),
     "body": F("Body", "textarea")},
    required=["title", "date"], identifier="memo_number")

# ---------------------------------------------------------------- Project & Data Records
TYPES["project_plan"] = T(
    "Project Plan", "project", ["project plan", "project charter", "প্রকল্প পরিকল্পনা"],
    [("Document information", ["title", "project_name", "date", "manager", "start_date", "end_date", "status"]),
     ("Tasks", [])],
    {"title": F("Title / subject"), "project_name": F("Project name"),
     "date": F("Date", "date"), "manager": F("Project manager"),
     "start_date": F("Start date", "date"), "end_date": F("End date", "date"),
     "status": F("Status")},
    required=["title", "project_name"], tables=[{"key": "tasks", "title": "Tasks", "columns": TASKS}],
    identifier="title")
TYPES["schedule"] = T(
    "Schedule", "project", ["schedule", "timeline", "work schedule", "সময়সূচি"],
    [("Document information", ["title", "project_name", "date", "owner", "start_date", "end_date"]),
     ("Tasks", [])],
    {"title": F("Title / subject"), "project_name": F("Project name"),
     "date": F("Date", "date"), "owner": F("Owner"),
     "start_date": F("Start date", "date"), "end_date": F("End date", "date")},
    required=["title"], tables=[{"key": "tasks", "title": "Tasks", "columns": TASKS}],
    identifier="title")
TYPES["report"] = T(
    "Report", "project", ["report", "status report", "analysis", "প্রতিবেদন"],
    [("Document information", ["title", "date", "author", "organization", "report_period"]),
     ("Overview", ["summary"])],
    {"title": F("Title / subject"), "date": F("Date", "date"), "author": F("Author"),
     "organization": F("Organization"), "report_period": F("Reporting period"),
     "summary": F("Summary", "textarea")},
    required=["title", "date"], identifier="title")
TYPES["dataset"] = T(
    "Dataset", "project", ["dataset", "data table", "spreadsheet", "ডেটাসেট"],
    [("Document information", ["title", "date", "source", "format", "row_count", "columns_list"]),
     ("Description", ["description"])],
    {"title": F("Title / subject"), "date": F("Date", "date"), "source": F("Source"),
     "format": F("Format"), "row_count": F("Row count", "number"),
     "columns_list": F("Columns", "textarea"), "description": F("Description", "textarea")},
    required=["title"], numeric=["row_count"], identifier="title")
TYPES["raw_export"] = T(
    "Raw Data Export", "project", ["raw export", "data export", "export", "dump"],
    [("Document information", ["title", "date", "source_system", "export_type", "record_count", "format"])],
    {"title": F("Title / subject"), "date": F("Date", "date"), "source_system": F("Source system"),
     "export_type": F("Export type"), "record_count": F("Record count", "number"),
     "format": F("Format")},
    required=["title"], numeric=["record_count"], identifier="title")
TYPES["archive"] = T(
    "Archive", "project", ["archive", "zip archive", "backup", "আর্কাইভ"],
    [("Document information", ["title", "date", "owner", "file_count", "contents_summary"]),
     ("Description", ["description"])],
    {"title": F("Title / subject"), "date": F("Date", "date"), "owner": F("Owner"),
     "file_count": F("File count", "number"), "contents_summary": F("Contents summary", "textarea"),
     "description": F("Description", "textarea")},
    required=["title"], numeric=["file_count"], identifier="title")

# Files that match nothing are no longer forced into "invoice"
TYPES["other"] = T(
    "Other / unknown", "other", [],
    [("Key details", ["title", "date"]), ("Content", ["short_summary"])],
    {"title": F("Title"), "date": F("Date", "date"), "short_summary": F("Summary", "textarea")},
    required=["title"])

CATEGORIES = [
    {"id": "financial", "label": "Financial & Accounting",
     "extensions": [".pdf", ".xlsx", ".xls", ".csv", ".ods"]},
    {"id": "legal", "label": "Legal & Compliance",
     "extensions": [".pdf", ".docx", ".doc", ".rtf"]},
    {"id": "sales", "label": "Sales & Marketing",
     "extensions": [".pptx", ".ppt", ".pdf", ".png", ".jpg", ".ai"]},
    {"id": "operations", "label": "Operations & SOPs",
     "extensions": [".docx", ".pdf", ".xlsx", ".vsdx", ".drawio"]},
    {"id": "hr", "label": "HR & Internal Governance",
     "extensions": [".docx", ".pdf", ".xlsx", ".odt"]},
    {"id": "project", "label": "Project & Data Records",
     "extensions": [".xlsx", ".csv", ".json", ".xml", ".zip"]},
    {"id": "other", "label": "Other", "extensions": []},
]
for _c in CATEGORIES:
    _c["types"] = [k for k, v in TYPES.items() if v["category"] == _c["id"]]

ALL_EXTENSIONS = sorted({e.lstrip(".") for c in CATEGORIES for e in c["extensions"]} |
                        {"jpeg", "tif", "tiff", "webp", "xls", "csv"})


def schema(type_id):
    return TYPES.get(type_id) or TYPES["other"]


def has_word(keyword, hay):
    """Whole-word match, so "sop" does not match inside another word."""
    if not keyword.isascii():
        return keyword in hay
    return re.search(r"(?<![a-z0-9])" + re.escape(keyword) + r"s?(?![a-z0-9])", hay) is not None


def detect(text, filename=""):
    """Keyword-score every type; "other" when nothing matches."""
    hay = (filename + "\n" + text).lower()
    name = filename.lower()
    best, score = "other", 0
    for tid, t in TYPES.items():
        points = 0
        for kw in t["keywords"]:
            if has_word(kw, name): points += 3
            elif has_word(kw, hay): points += 1
        if tid == "bank_statement" and "bank" in name: points += 3
        if points > score:
            best, score = tid, points
    if score == 0 and "receipt" in hay:
        best = "receipt"
    return best


def public_schema():
    return {"categories": CATEGORIES, "types": TYPES, "extensions": ALL_EXTENSIONS}
