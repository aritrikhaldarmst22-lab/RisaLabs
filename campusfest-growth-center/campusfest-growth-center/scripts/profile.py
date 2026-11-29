import sys, pandas as pd, warnings
warnings.filterwarnings("ignore")
path = sys.argv[1]
xl = pd.read_excel(path, sheet_name=None)
for name, df in xl.items():
    if name in ("Read me", "Field guide"): continue
    df = df.dropna(how="all")
    print(f"\n=== {name}: {len(df)} rows x {df.shape[1]} cols")
    # full-row duplicates
    print("  exact duplicate rows:", int(df.duplicated().sum()))
    idcols = [c for c in df.columns if c.endswith("_id") or c in ("history_id","interaction_id","activity_id","event_id")]
    for c in idcols:
        nn = df[c].notna().sum()
        print(f"  {c}: non-null={nn} distinct={df[c].nunique()} nulls={df[c].isna().sum()}")
    nulls = df.isna().sum()
    nulls = nulls[nulls>0]
    if len(nulls): print("  nulls:", dict(nulls))
    for c in df.columns:
        if (df[c].dtype == object or pd.api.types.is_string_dtype(df[c])) and df[c].nunique() <= 15 and not c.endswith("_id"):
            print(f"  {c}: {dict(df[c].value_counts(dropna=False))}")
        if "datetime" in str(df[c].dtype):
            print(f"  {c}: {df[c].min()} -> {df[c].max()}")
