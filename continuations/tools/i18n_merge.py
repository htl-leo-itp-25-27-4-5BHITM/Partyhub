#!/usr/bin/env python3
"""export <lang> <out.json>: English source of app-catalog keys missing in <lang>
   (plural keys expanded to the language's CLDR categories; source = English _one for one, else _other).
merge <lang> <in.json>: set translated keys, drop keys unknown to English, order like en."""
import json, sys, os, subprocess

LOC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../src/main/resources/META-INF/resources/i18n/locales")
EN_CATS = ("zero", "one", "two", "few", "many", "other")


def cats(lang):
    out = subprocess.run(["node", "-e", f"console.log(JSON.stringify(new Intl.PluralRules('{lang}').resolvedOptions().pluralCategories))"],
                         capture_output=True, text=True, check=True).stdout
    got = json.loads(out)
    return [c for c in EN_CATS if c in got]


def flat(o, p=""):
    out = {}
    for k, v in o.items():
        key = f"{p}.{k}" if p else k
        if isinstance(v, dict):
            out.update(flat(v, key))
        else:
            out[key] = v
    return out


def load(lang, ns):
    f = f"{LOC}/{lang}/{ns}.json"
    return json.load(open(f, encoding="utf-8")) if os.path.exists(f) else {}


def namespaces():
    return sorted(f[:-5] for f in os.listdir(f"{LOC}/en") if f.endswith(".json"))


def plural_base(k):
    for c in EN_CATS:
        if k.endswith("_" + c):
            return k[: -len(c) - 1], c
    return None, None


def target_keys(en_flat, lang_cats):
    """Ordered (target key, english source) pairs for the language."""
    res, done = [], set()
    for k, v in en_flat.items():
        base, c = plural_base(k)
        if base is None or f"{base}_other" not in en_flat:
            res.append((k, v))
            continue
        if base in done:
            continue
        done.add(base)
        for lc in lang_cats:
            src = en_flat.get(f"{base}_{lc}") or en_flat.get(f"{base}_other")
            res.append((f"{base}_{lc}", src))
    return res


def export(lang, out):
    lc = cats(lang)
    res = {}
    for ns in namespaces():
        have = flat(load(lang, ns))
        for k, v in target_keys(flat(load("en", ns)), lc):
            if k not in have:
                res[f"{ns}:{k}"] = v
    json.dump(res, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(len(res), "keys")


def nest(pairs):
    root = {}
    for k, v in pairs:
        parts = k.split(".")
        d = root
        for p in parts[:-1]:
            d = d.setdefault(p, {})
        d[parts[-1]] = v
    return root


def merge(lang, inp):
    lc = cats(lang)
    new = json.load(open(inp, encoding="utf-8"))
    for ns in namespaces():
        vals = flat(load(lang, ns))
        vals.update({k.split(":", 1)[1]: v for k, v in new.items() if k.split(":", 1)[0] == ns})
        pairs = [(k, vals[k]) for k, _ in target_keys(flat(load("en", ns)), lc) if k in vals]
        if not pairs:
            continue
        os.makedirs(f"{LOC}/{lang}", exist_ok=True)
        with open(f"{LOC}/{lang}/{ns}.json", "w", encoding="utf-8") as f:
            json.dump(nest(pairs), f, ensure_ascii=False, indent=2)
            f.write("\n")


if __name__ == "__main__":
    {"export": export, "merge": merge}[sys.argv[1]](sys.argv[2], sys.argv[3])
