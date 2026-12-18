from pathlib import Path
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
import fitz
root=Path(__file__).resolve().parents[1]
pdf=root/'交付资料/一页说明.pdf'
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True)
 page=b.new_page()
 page.goto(pdf.with_suffix('.html').as_uri())
 page.evaluate('document.fonts.ready')
 page.pdf(path=str(pdf),print_background=True,prefer_css_page_size=True)
 b.close()
p=PdfReader(str(pdf))
print('PDF pages:',len(p.pages),p.pages[0].extract_text()[-142:])
f=fitz.open(pdf)
f[0].get_pixmap(matrix=fitz.Matrix(1.4,1.4)).save(root/'tests/onepage.png')
assert len(p.pages)==1
