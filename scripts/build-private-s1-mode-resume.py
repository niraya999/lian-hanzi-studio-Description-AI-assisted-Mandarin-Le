import sys,base64,hashlib,tarfile,io,re,os,copy,gzip
from pathlib import Path
from argparse import ArgumentParser
ap=ArgumentParser(description="Patch an existing private staging-only candidate locally, without uploading or deploying")
ap.add_argument("source",type=Path);ap.add_argument("output",type=Path)
ap.add_argument("--sha256",required=True)
args=ap.parse_args()
b=args.source.read_bytes()
H=lambda d:hashlib.sha256(d).hexdigest()
assert H(b)==args.sha256.lower()
t=tarfile.open(fileobj=io.BytesIO(b)); members=t.getmembers(); old={m.name:t.extractfile(m).read() for m in members if m.isfile()}; new=dict(old)
base="assets/living-book-engine/s1-qa/"
r=old[base+"epub-reader.mjs"].decode()
# exact source replacement counts and input archive checksum protect against unexpected candidates
def replace(s,a,b):
 assert s.count(a)==1, (a,s.count(a))
 return s.replace(a,b,1)
r=replace(r,"r6-language-sync.mjs?v=r6-language-open-1","r6-language-sync.mjs?v=s1-mode-resume-1")
r=replace(r,'''        if(book.id===season2Book.id || book.multilingual) applyR6ShelfLanguage($('#languageSelect'), $('[data-shelf-facet="language"]')?.value, book.supportedLanguages);
        openReader(book);''','''        const concreteShelf=(book.id===season2Book.id || book.multilingual) && applyR6ShelfLanguage($('#languageSelect'), $('[data-shelf-facet="language"]')?.value, book.supportedLanguages);
        openReader(book,{shelfLocale:concreteShelf?$('#languageSelect').value:null});''')
r=replace(r,"async function openReader(book = EPUB_BOOKS.act1) {","async function openReader(book = EPUB_BOOKS.act1, {shelfLocale=null} = {}) {")
r=replace(r,"    unbindR6Language = (activeBook.id===season2Book.id || activeBook.multilingual) ? bindR6Language(epubFrame.contentDocument, $('#languageSelect')) : () => {};","""    // Opt-in only for the authenticated, verified Season I candidate. Reuse its existing identity namespace.
    const modeKey=activeBook.verifiedRelease && activeBook.multilingual && activeBook.accountId ? privateReadingKey('reading-mode') : null;
    const modeOptions=modeKey ? {shelfLocale,defaultLocale:'id',readMode:()=>readReadingState(modeKey,null),writeMode:mode=>writeReadingState(modeKey,mode)} : {};
    unbindR6Language = (activeBook.id===season2Book.id || activeBook.multilingual) ? bindR6Language(epubFrame.contentDocument, $('#languageSelect'),modeOptions) : () => {};""")
assert "openReader(activeBook);" in r
r=replace(r,"openReader(activeBook);","openReader(activeBook,{shelfLocale});")
new[base+"epub-reader.mjs"]=r.encode()
repo=Path(__file__).resolve().parent.parent
new[base+"r6-language-sync.mjs"]=(repo/"living-book-engine/r6-language-sync.mjs").read_bytes()
index=old[base+"index.html"].decode()
index,n=re.subn(r'(epub-reader\.mjs\?v=)[^"\s]+',r'\g<1>s1-mode-resume-1',index); assert n==1
new[base+"index.html"]=index.encode()
new["qa/r6-reading-mode.test.mjs"]=(repo/"tests/r6-reading-mode.test.mjs").read_text().replace("../living-book-engine/r6-language-sync.mjs","../assets/living-book-engine/s1-qa/r6-language-sync.mjs").encode()
readme=old["STAGING-ONLY.md"].decode()+"\n\n## v0.4 mode-resume targeted delta, NOT DEPLOYED\n- No EPUB/registry/identifier/book-key or auth changes. Only 3 reader assets changed (cache bust, owner/book-scoped mode selection).\n- Source tar SHA256: "+H(b)+"\n- Explicit concrete shelf locale wins; All or no filter restores saved reading mode; legacy/S2 behavior unchanged.\n- Node tests: node --test qa/r6-reading-mode.test.mjs\n- Actual hosted staging retest required before any release.\n"
new["STAGING-ONLY.md"]=readme.encode()
# regenerate existing manifest using exactly original format, preserving every listed path; add test if manifest tracks nonassets
manifest=old["SHA256SUMS"].decode(); out=[]
for line in manifest.splitlines():
 if not line.strip():continue
 m=re.fullmatch(r'([0-9a-f]{64})(\s+\*?)(.+)',line); assert m, line
 name=m.group(3); path=name.removeprefix("./")
 assert path in old and H(old[path])==m.group(1),(path,"source manifest mismatch")
 out.append(H(new[path])+m.group(2)+name)
out.append(H(new["qa/r6-reading-mode.test.mjs"])+"  qa/r6-reading-mode.test.mjs")
new["SHA256SUMS"]=("\n".join(out)+"\n").encode()
path=args.output
with open(path,"xb") as raw:
 with gzip.GzipFile(filename="",mode="wb",fileobj=raw,mtime=0) as gz:
  with tarfile.open(fileobj=gz,mode="w") as dest:
   for m in members:
    mm=copy.copy(m)
    if m.isfile():
     data=new[m.name];mm.size=len(data);dest.addfile(mm,io.BytesIO(data))
    else:dest.addfile(mm)
   for name in set(new)-set(old):
    m=tarfile.TarInfo(name);m.size=len(new[name]);m.mode=0o600;dest.addfile(m,io.BytesIO(new[name]))
with tarfile.open(path) as verify:
 for k,v in new.items():assert verify.extractfile(k).read()==v
print("ARCHIVE_SHA256",H(open(path,"rb").read()))
for name in new:
 if new[name]!=old.get(name):print("CHANGED",name,H(new[name]))
print("UNCHANGED",sum(old.get(k)==v for k,v in new.items()))
