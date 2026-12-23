"""Builds the public web pages Play Console links to from docs/store/*.md.

  python3 scripts/store/build-pages.py   # then: firebase deploy --only hosting

Writes hosting/public/{index,privacy,delete-account}.html. Only the Markdown
these docs use is handled: headings, paragraphs, **bold**, _italic_, lists,
tables. Edit the .md files, never the generated HTML.
"""
import html
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'hosting', 'public')

PAGES = [
    ('privacy.html', 'docs/store/privacy-policy.md', 'UnitHub — Privacy Policy'),
    ('delete-account.html', 'docs/store/account-deletion.md', 'Delete your UnitHub account'),
]

CSS = """
body{font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;max-width:760px;margin:0 auto;padding:24px 16px 48px;color:#1b1f1d;background:#fff}
h1{font-size:1.7em;line-height:1.25;color:#1f6f4a}h2{font-size:1.25em;margin-top:2em}
table{border-collapse:collapse;width:100%;font-size:.95em}th,td{border:1px solid #d5dbd8;padding:8px;text-align:start;vertical-align:top}
th{background:#f1f5f3}a{color:#1f6f4a}footer{margin-top:3em;font-size:.9em;color:#5b6461}
@media (prefers-color-scheme:dark){body{background:#121614;color:#e4e9e6}h1,a{color:#7fd1a6}th{background:#1d2421}th,td{border-color:#38423e}footer{color:#9aa5a0}}
"""


def inline(text):
    text = html.escape(text, quote=False)
    text = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', text)
    text = re.sub(r'(?<![\w])_(.+?)_(?![\w])', r'<em>\1</em>', text)
    text = re.sub(r'`(.+?)`', r'<code>\1</code>', text)
    text = re.sub(r'([\w.+-]+@[\w-]+\.[\w.]+)', r'<a href="mailto:\1">\1</a>', text)
    return text


def convert(md):
    out, para, lines = [], [], md.splitlines()

    def flush():
        if para:
            # A line starting with a bold label ("**Contact:** …") stays on its own line.
            text = ''.join(('<br>' if l.startswith('**') and j else ' ' if j else '') + inline(l) for j, l in enumerate(para))
            out.append('<p>' + text + '</p>')
            para.clear()

    i = 0
    while i < len(lines):
        line = lines[i].rstrip()
        m = re.match(r'^(#{1,3}) (.*)', line)
        if m:
            flush()
            n = len(m.group(1))
            out.append(f'<h{n}>{inline(m.group(2))}</h{n}>')
        elif line.startswith('|'):
            flush()
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                rows.append([c.strip() for c in lines[i].strip().strip('|').split('|')])
                i += 1
            head, body = rows[0], [r for r in rows[1:] if not all(re.fullmatch(r'-+', c) for c in r)]
            out.append('<table><thead><tr>' + ''.join(f'<th>{inline(c)}</th>' for c in head) + '</tr></thead><tbody>')
            out += ['<tr>' + ''.join(f'<td>{inline(c)}</td>' for c in r) + '</tr>' for r in body]
            out.append('</tbody></table>')
            continue
        elif re.match(r'^(\d+\.|[-*]) ', line):
            flush()
            tag = 'ol' if line[0].isdigit() else 'ul'
            out.append(f'<{tag}>')
            while i < len(lines) and re.match(r'^(\d+\.|[-*]) ', lines[i]):
                item = re.sub(r'^(\d+\.|[-*]) ', '', lines[i].strip())
                i += 1
                while i < len(lines) and lines[i].startswith('  ') and lines[i].strip():
                    item += ' ' + lines[i].strip()
                    i += 1
                out.append(f'<li>{inline(item)}</li>')
            out.append(f'</{tag}>')
            continue
        elif not line.strip():
            flush()
        else:
            para.append(line.strip())
        i += 1
    flush()
    return '\n'.join(out)


def page(title, body):
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<style>{CSS}</style>
</head>
<body>
{body}
<footer><a href="/privacy">Privacy policy</a> · <a href="/delete-account">Delete your account</a></footer>
</body>
</html>
"""


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, src, title in PAGES:
        with open(os.path.join(ROOT, src), encoding='utf-8') as f:
            body = convert(f.read())
        with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
            f.write(page(title, body))
    index = '<h1>UnitHub</h1>\n<p>A simple rent manager for owners and tenants.</p>\n'
    with open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8') as f:
        f.write(page('UnitHub', index))
    print('wrote', ', '.join(['index.html'] + [p[0] for p in PAGES]), 'to', OUT)


if __name__ == '__main__':
    main()
