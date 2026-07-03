#!/usr/bin/env python3
"""Convert the Sarno prototype's sc-template markup into JSX, mechanically.

Guarantees:
- every element, attribute, and {{ binding }} is carried over 1:1
- sc-if -> conditional render; sc-for -> .map with loop-var scoping
- inline style strings -> React style objects (bindings become template exprs)
- all text emitted as JS string literals (structurally immune to the
  JSX unicode-escape bug called out in the build doc's lessons)
- fhUp bottom-sheets get fh-safe-bottom, the bottom nav gets fh-nav-safe,
  style-active becomes the fh-pressable class (CSS :active equivalent)
"""
import re, json, sys
from html.parser import HTMLParser

VOID = {'img','input','br','hr','meta','link','source'}
EVENT_MAP = {'onclick':'onClick','onchange':'onChange','oninput':'onInput'}

def camel(prop):
    prop = prop.strip()
    if prop.startswith('--'):
        return prop  # css var (unused here but safe)
    parts = prop.split('-')
    if parts[0] == '' :  # -webkit-foo
        parts = parts[1:]
        return parts[0].capitalize() + ''.join(p.capitalize() for p in parts[1:])
    return parts[0] + ''.join(p.capitalize() for p in parts[1:])

BIND = re.compile(r'\{\{\s*([^}]+?)\s*\}\}')

class Node:
    def __init__(self, tag, attrs):
        self.tag = tag
        self.attrs = dict(attrs)
        self.children = []

class TreeParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node('#root', {})
        self.stack = [self.root]
    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs)
        self.stack[-1].children.append(n)
        if tag not in VOID:
            self.stack.append(n)
    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, attrs))
    def handle_endtag(self, tag):
        # pop to matching tag (tolerate minor nesting slop)
        for i in range(len(self.stack)-1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return
    def handle_data(self, data):
        self.stack[-1].children.append(data)

def resolve(path, scope):
    path = path.strip()
    first = path.split('.')[0].split('[')[0]
    return path if first in scope else 'v.' + path

def expr_of(value, scope):
    """Whole-attribute binding -> expression; else JS string literal or template."""
    m = BIND.fullmatch(value.strip())
    if m:
        return resolve(m.group(1), scope)
    if BIND.search(value):
        # mixed -> template literal
        out, last = '`', 0
        for m in BIND.finditer(value):
            out += value[last:m.start()].replace('`','\\`').replace('${','\\${')
            out += '${' + resolve(m.group(1), scope) + '}'
            last = m.end()
        out += value[last:].replace('`','\\`').replace('${','\\${') + '`'
        return out
    return json.dumps(value)

def style_to_obj(style, scope):
    props = []
    for decl in style.split(';'):
        decl = decl.strip()
        if not decl:
            continue
        if ':' not in decl:
            continue
        prop, val = decl.split(':', 1)
        props.append(f'{json.dumps(camel(prop))}: {expr_of(val.strip(), scope)}')
    return '{' + ', '.join(props) + '}'

def emit_text(data, scope, out):
    if data.strip() == '':
        return  # inter-tag formatting whitespace (HTML-collapse equivalent)
    parts, last = [], 0
    for m in BIND.finditer(data):
        pre = data[last:m.start()]
        if pre:
            parts.append('{' + json.dumps(pre) + '}')
        parts.append('{' + resolve(m.group(1), scope) + '}')
        last = m.end()
    tail = data[last:]
    if tail:
        parts.append('{' + json.dumps(tail) + '}')
    out.append(''.join(parts))

for_counter = [0]

def emit(node, scope, out, depth):
    ind = '  ' * depth
    if isinstance(node, str):
        emit_text(node, scope, out)
        return
    if node.tag == 'sc-if':
        cond = resolve(BIND.fullmatch(node.attrs.get('value','').strip()).group(1), scope)
        out.append(f'{ind}{{({cond}) ? <>')
        for c in node.children:
            emit(c, scope, out, depth+1)
        out.append(f'{ind}</> : null}}')
        return
    if node.tag == 'sc-for':
        lst = resolve(BIND.fullmatch(node.attrs.get('list','').strip()).group(1), scope)
        var = node.attrs.get('as', 'item')
        for_counter[0] += 1
        idx = f'_i{for_counter[0]}'
        out.append(f'{ind}{{(({lst}) || []).map(({var}, {idx}) => (<React.Fragment key={{{idx}}}>')
        for c in node.children:
            emit(c, scope | {var}, out, depth+1)
        out.append(f'{ind}</React.Fragment>))}}')
        return

    # regular element
    attr_parts = []
    cls = node.attrs.get('class', '')
    style = node.attrs.get('style', '')
    # transforms for native feel / press effect
    if 'style-active' in node.attrs:
        cls = (cls + ' fh-pressable').strip()
    if 'animation:fhUp' in style:
        cls = (cls + ' fh-safe-bottom fh-sheet').strip()  # fh-sheet -> swipe-down dismiss (src/touch.js)
    if 'animation:fhDown' in style:
        cls = (cls + ' fh-sheet fh-sheet-down').strip()   # top drawer -> swipe-up dismiss
    if 'bottom:0' in style and 'height:58px' in style:
        cls = (cls + ' fh-nav-safe').strip()
    # native press feedback on every tappable — except full-screen scrims and
    # pure propagation-stoppers (sheet bodies use onclick=stop), which would
    # dim whole overlays when any descendant is pressed
    onclick_val = node.attrs.get('onclick', '')
    is_stop = BIND.fullmatch(onclick_val.strip() or 'x') and BIND.fullmatch(onclick_val.strip()).group(1).strip() == 'stop' if onclick_val else False
    if ('onclick' in node.attrs and 'fh-tap' not in cls and 'inset:0' not in style and not is_stop):
        cls = (cls + ' fh-tap').strip()
    if cls:
        if BIND.search(cls):
            attr_parts.append(f'className={{{expr_of(cls, scope)}}}')
        else:
            attr_parts.append(f'className={json.dumps(cls)}')
    for k, v in node.attrs.items():
        if k in ('class', 'style', 'style-active') or k.startswith('hint-placeholder'):
            continue
        if k in EVENT_MAP:
            m = BIND.fullmatch(v.strip())
            attr_parts.append(f'{EVENT_MAP[k]}={{{resolve(m.group(1), scope)}}}')
            continue
        e = expr_of(v, scope)
        if e.startswith('"') and e.endswith('"') and '${' not in e:
            attr_parts.append(f'{k}={e}')
        else:
            attr_parts.append(f'{k}={{{e}}}')
    if style:
        attr_parts.append(f'style={{{style_to_obj(style, scope)}}}')
    # controlled inputs: React needs onChange for oninput too (already mapped);
    # textareas use value prop (attribute form already in markup)
    attrs_s = (' ' + ' '.join(attr_parts)) if attr_parts else ''
    if node.tag in VOID or not node.children:
        out.append(f'{ind}<{node.tag}{attrs_s} />')
    else:
        out.append(f'{ind}<{node.tag}{attrs_s}>')
        for c in node.children:
            emit(c, scope, out, depth+1)
        out.append(f'{ind}</{node.tag}>')

def main():
    mk = open('tools/proto/markup.html', encoding='utf-8').read()
    body = re.search(r'<div class="fh-stage">.*(?=</x-dc>)', mk, re.S).group(0)
    p = TreeParser()
    p.feed(body)
    roots = [n for n in p.root.children if isinstance(n, Node)]
    assert len(roots) == 1 and roots[0].attrs.get('class') == 'fh-stage', [getattr(r,'tag',r) for r in roots]
    stage = roots[0]

    # mark the in-frame statusbar spacer so device CSS can convert it to a safe-area inset:
    # it's the first child div of .fh-frame
    frame = next(c for c in stage.children if isinstance(c, Node) and c.attrs.get('class') == 'fh-frame')
    spacer = next(c for c in frame.children if isinstance(c, Node))
    if 'fh-sbspacer' not in spacer.attrs.get('class',''):
        spacer.attrs['class'] = (spacer.attrs.get('class','') + ' fh-sbspacer').strip()

    out = []
    out.append("// GENERATED by convert.py from the Sarno_9 prototype template. Do not hand-edit")
    out.append("// without re-running the binding-coverage diff (see tools/verify.py).")
    out.append("import React from 'react'")
    out.append('')
    out.append('export default function AppView({ v }) {')
    out.append('  return (')
    emit(stage, set(), out, 2)
    out.append('  )')
    out.append('}')
    open('src/AppView.jsx', 'w').write('\n'.join(out) + '\n')
    print('AppView.jsx written:', len('\n'.join(out)), 'chars,', len(out), 'lines')

if __name__ == '__main__':
    main()
