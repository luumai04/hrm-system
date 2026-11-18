"""Trích văn bản và bảng từ các file .docx trong một thư mục sang .txt.

Cách dùng: python -I -X utf8 docx2txt.py <thư-mục-docx> <thư-mục-kết-quả>
"""
import glob
import os
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'


def para_text(p):
    out = []
    for n in p.iter():
        if n.tag == W + 't':
            out.append(n.text or '')
        elif n.tag == W + 'tab':
            out.append('\t')
        elif n.tag == W + 'br':
            out.append(' / ')
    return ''.join(out)


def heading_prefix(p):
    pr = p.find(W + 'pPr')
    style = pr.find(W + 'pStyle') if pr is not None else None
    m = re.match(r'heading\s*(\d)', (style.get(W + 'val') or '') if style is not None else '', re.I)
    return '#' * int(m.group(1)) + ' ' if m else ''


def walk(body, lines):
    for el in list(body):
        if el.tag == W + 'p':
            text = para_text(el).strip()
            if text:
                lines.append(heading_prefix(el) + text)
        elif el.tag == W + 'tbl':
            for tr in el.findall(W + 'tr'):
                cells = [' '.join(para_text(p).strip() for p in tc.iter(W + 'p') if para_text(p).strip())
                         for tc in tr.findall(W + 'tc')]
                lines.append('| ' + ' | '.join(cells) + ' |')
            lines.append('')
        elif el.tag == W + 'sdt':
            content = el.find(W + 'sdtContent')
            if content is not None:
                walk(content, lines)


def main(src, dst):
    os.makedirs(dst, exist_ok=True)
    for path in glob.glob(os.path.join(src, '*.docx')):
        root = ET.fromstring(zipfile.ZipFile(path).read('word/document.xml'))
        lines = []
        walk(root.find(W + 'body'), lines)
        name = os.path.basename(path).replace('.docx', '.txt')
        with open(os.path.join(dst, name), 'w', encoding='utf-8') as f:
            f.write('\n'.join(lines))
        print(name, len(lines), 'dòng')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
