import { zipSync, strToU8 } from 'fflate'
import { draftMarkdown } from './writing.js'

const xml = (input) =>
  String(input)
    .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
const types = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'
const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

function paragraph(raw) {
  const mark = raw.match(/^(#{1,3})\s+/)?.[1].length || 0
  const value = raw
    .replace(/^#{1,3}\s+/, '')
    .replace(/^- \[ \] /, '☐ ')
    .replace(/^- \[x\] /i, '☑ ')
    .replace(/^- /, '•  ')
  return (
    '<w:p><w:pPr>' +
    (mark ? '<w:pStyle w:val="Heading' + mark + '"/><w:keepNext/>' : '') +
    '<w:spacing w:before="' +
    (mark ? 180 : 0) +
    '" w:after="80" w:line="340" w:lineRule="auto"/></w:pPr><w:r><w:t xml:space="preserve">' +
    xml(value) +
    '</w:t></w:r></w:p>'
  )
}
function relationships(name, file) {
  return (
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
    rel +
    name +
    '" Target="' +
    file +
    '"/></Relationships>'
  )
}
export function wordDocument(doc) {
  const body = draftMarkdown(doc).split(/\r?\n/).map(paragraph).join('')
  const files = {
    '[Content_Types].xml':
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="' +
      types +
      'document.main+xml"/><Override PartName="/word/styles.xml" ContentType="' +
      types +
      'styles+xml"/></Types>',
    '_rels/.rels': relationships('officeDocument', 'word/document.xml'),
    'word/_rels/document.xml.rels': relationships('styles', 'styles.xml'),
    'word/document.xml':
      '<w:document xmlns:w="' +
      w +
      '"><w:body>' +
      body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1250" w:right="1250" w:left="1250" w:bottom="1250" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>',
    'word/styles.xml':
      '<w:styles xmlns:w="' +
      w +
      '"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Yu Mincho"/><w:sz w:val="22"/><w:lang w:val="en-US" w:eastAsia="ja-JP"/></w:rPr></w:style>' +
      [1, 2, 3]
        .map(
          (n) =>
            '<w:style w:type="paragraph" w:styleId="Heading' +
            n +
            '"><w:name w:val="heading ' +
            n +
            '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:outlineLvl w:val="' +
            (n - 1) +
            '"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Yu Gothic"/><w:b/><w:sz w:val="' +
            [0, 36, 28, 24][n] +
            '"/></w:rPr></w:style>',
        )
        .join('') +
      '</w:styles>',
  }
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([path, entry]) => [path, strToU8(header + entry)])),
    { level: 6 },
  )
}
