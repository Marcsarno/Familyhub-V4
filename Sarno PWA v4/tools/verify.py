#!/usr/bin/env python3
"""Coverage diff: prototype markup inventory vs generated AppView.jsx + logic.js.
Run after ANY edit to AppView.jsx or logic.js. All four checks must print OK."""
import re, sys

mk = open('tools/proto/markup.html', encoding='utf-8').read()
body = re.search(r'<div class="fh-stage">.*(?=</x-dc>)', mk, re.S).group(0)
jsx = open('src/AppView.jsx', encoding='utf-8').read()
logic = open('src/logic.js', encoding='utf-8').read()
proto = open('tools/proto/app.clean.js', encoding='utf-8').read()

fails = 0

# 1. every unique {{ binding }} appears in the JSX (as v.path or scoped path)
# (hint-placeholder-* attrs are prototype renderer hints, not bindings)
body_nohints = re.sub(r'hint-placeholder-[\w-]+="\{\{[^}]*\}\}"', '', body)
binds = sorted(set(re.findall(r'\{\{\s*([^}]+?)\s*\}\}', body_nohints)))
missing = [b for b in binds if (('v.'+b) not in jsx and re.search(r'[^\w.]'+re.escape(b)+r'[^\w]', jsx) is None)]
print(f'1. bindings: {len(binds)} unique in prototype; missing in JSX: {len(missing)}', 'OK' if not missing else 'FAIL '+str(missing[:10])); fails += bool(missing)

# 2. every event handler binding survives with the right React prop
for ev, prop in [('onclick','onClick'),('onchange','onChange'),('oninput','onInput')]:
    hs = re.findall(ev+r'="\{\{\s*([^}]+?)\s*\}\}"', body)
    miss = [h for h in set(hs) if not re.search(prop+r'=\{(v\.)?'+re.escape(h)+r'\}', jsx)]
    print(f'2. {ev}: {len(hs)} in prototype ({len(set(hs))} unique); missing: {len(miss)}', 'OK' if not miss else 'FAIL '+str(miss[:10])); fails += bool(miss)

# 3. element census: tag counts must match between prototype body and JSX
def census(txt, tags):
    return {t: len(re.findall(r'<'+t+r'[\s>/]', txt)) for t in tags}
tags = ['div','span','i','img','input','textarea','select','option','button','sc-if','sc-for']
pc = census(body, tags)
jc = census(jsx, [t for t in tags if not t.startswith('sc-')])
diffs = {t: (pc[t], jc.get(t)) for t in jc if pc[t] != jc[t]}
print('3. element census:', 'OK' if not diffs else 'FAIL '+str(diffs)); fails += bool(diffs)
print('   (sc-if:', pc['sc-if'], '→ ternaries:', jsx.count('? <>'), '| sc-for:', pc['sc-for'], '→ maps:', jsx.count('.map(('), ')')
fails += (pc['sc-if'] != jsx.count('? <>')) or (pc['sc-for'] != jsx.count('.map(('))

# 4. logic parity: every method in the prototype class exists verbatim-named in logic.js
methods = set(re.findall(r'^\s{2}([a-zA-Z_$][\w$]*)\s*(?:=\s*)?\(', proto, re.M))
lmiss = [m for m in sorted(methods) if not re.search(r'^\s{2}'+re.escape(m)+r'\s*(?:=\s*)?\(', logic, flags=re.M)]
print(f'4. logic methods: {len(methods)} in prototype; missing in port: {len(lmiss)}', 'OK' if not lmiss else 'FAIL '+str(lmiss[:10])); fails += bool(lmiss)

sys.exit(1 if fails else 0)
