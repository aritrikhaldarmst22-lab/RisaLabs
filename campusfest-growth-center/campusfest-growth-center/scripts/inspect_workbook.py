import sys, openpyxl
path = sys.argv[1]
wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
for ws in wb.worksheets:
    rows = list(ws.iter_rows(values_only=True))
    print(f"\n=== SHEET: {ws.title} | rows={len(rows)} cols={max((len(r) for r in rows), default=0)}")
    if ws.title.lower() in ("read me", "readme", "field guide"):
        for r in rows:
            vals = [str(v) for v in r if v is not None]
            if vals: print(" | ".join(vals))
    else:
        for r in rows[:4]:
            print(r)
