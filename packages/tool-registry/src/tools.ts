import type { FileFormat, ToolCategory, ToolDefinition } from '@crownprism/shared-types';

const MB = 1024 * 1024;

const IMAGE_FORMATS: FileFormat[] = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'ico', 'jfif', 'avif', 'heic', 'heif', 'psd'];
const BROWSER_IMAGE_INPUTS: FileFormat[] = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'svg', 'jfif'];

export const TOOL_REGISTRY: ToolDefinition[] = [
  {
    id: 'merge-pdf',
    slug: 'merge-pdf',
    category: 'pdf',
    title: { en: 'Merge PDF', hi: 'PDF मर्ज करें' },
    shortTitle: { en: 'Merge PDF', hi: 'PDF मर्ज' },
    description: {
      en: 'Combine multiple PDFs and images into a single PDF with page-level reordering, rotation, duplication, blank page insertion, and paper sizing.',
      hi: 'कई PDF और छवियों को पेज-स्तर पर क्रमबद्ध, घुमाने, डुप्लिकेट करने और आकार चुनने के साथ एक PDF में जोड़ें।'
    },
    instructions: {
      en: 'Add PDF files or images, drag pages into your exact order, rotate or remove unwanted pages, pick an output paper size, and download the merged PDF.',
      hi: 'PDF फाइलें या छवियां जोड़ें, पेजों को सही क्रम में व्यवस्थित करें, अवांछित पेज हटाएं और मर्ज की गई PDF डाउनलोड करें।'
    },
    inputFormats: ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
    outputFormats: ['pdf'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 50, maxPages: 500 },
    engine: 'pdf-lib + pdfjs-dist / pikepdf',
    previewRenderer: 'pdf',
    workflowCompatible: true,
    relatedToolIds: ['split-pdf', 'organize-pdf', 'compress-pdf', 'edit-pdf'],
    configFields: [
      {
        key: 'paperSize',
        type: 'select',
        label: { en: 'Output Paper Size', hi: 'आउटपुट पेपर आकार' },
        defaultValue: 'original',
        options: [
          { value: 'original', label: { en: 'Keep Original Sizes', hi: 'मूल आकार रखें' } },
          { value: 'a4', label: { en: 'A4 (210 × 297 mm)', hi: 'A4 (210 × 297 मिमी)' } },
          { value: 'letter', label: { en: 'US Letter (8.5 × 11 in)', hi: 'US लेटर' } },
          { value: 'legal', label: { en: 'Legal (8.5 × 14 in)', hi: 'लीगल' } },
          { value: 'a3', label: { en: 'A3 (297 × 420 mm)', hi: 'A3' } },
          { value: 'a5', label: { en: 'A5 (148 × 210 mm)', hi: 'A5' } }
        ]
      },
      {
        key: 'preserveBookmarks',
        type: 'boolean',
        label: { en: 'Preserve Bookmarks (Server Engine)', hi: 'बुकमार्क सुरक्षित रखें' },
        defaultValue: true
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Dynamic XFA forms flatten during merge; password-protected PDFs must be unlocked first.',
      hi: 'पासवर्ड से सुरक्षित PDF को पहले अनलॉक करना आवश्यक है।'
    },
    faqs: [
      {
        question: { en: 'Are my PDFs uploaded when merging?', hi: 'क्या मर्ज करते समय मेरी PDF अपलोड होती हैं?' },
        answer: {
          en: 'No. By default Merge PDF runs completely inside your browser so your files stay on your device.',
          hi: 'नहीं। डिफ़ॉल्ट रूप से मर्ज PDF पूरी तरह आपके ब्राउज़र में चलता है।'
        }
      }
    ],
    keywords: ['combine', 'join', 'pdf', 'append', 'binder']
  },
  {
    id: 'split-pdf',
    slug: 'split-pdf',
    category: 'pdf',
    title: { en: 'Split PDF', hi: 'PDF विभाजित करें' },
    shortTitle: { en: 'Split PDF', hi: 'PDF स्प्लिट' },
    description: {
      en: 'Split PDF documents by custom page expressions, every N pages, odd/even pages, bookmarks, or approximate file size, exported as PDF or ZIP.',
      hi: 'कस्टम पेज रेंज, हर N पेज, विषम/सम पेज, बुकमार्क या फाइल आकार के आधार पर PDF विभाजित करें।'
    },
    instructions: {
      en: 'Select a PDF, choose a split strategy such as 1-5,8,12-16 or every N pages, preview output parts, and export as individual PDFs or a ZIP archive.',
      hi: 'PDF चुनें, विभाजन का तरीका चुनें जैसे 1-5,8,12-16, और PDF या ZIP में डाउनलोड करें।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['pdf', 'zip'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 1, maxPages: 500 },
    engine: 'pdf-lib + jszip / pikepdf',
    previewRenderer: 'pdf',
    workflowCompatible: true,
    relatedToolIds: ['merge-pdf', 'organize-pdf', 'compress-pdf', 'pdf-to-jpg'],
    configFields: [
      {
        key: 'mode',
        type: 'select',
        label: { en: 'Split Mode', hi: 'विभाजन मोड' },
        defaultValue: 'ranges',
        options: [
          { value: 'ranges', label: { en: 'Custom Page Ranges (e.g. 1-3,5,7-9)', hi: 'कस्टम पेज रेंज' } },
          { value: 'every_n', label: { en: 'Split Every N Pages', hi: 'हर N पेज पर विभाजित करें' } },
          { value: 'each_page', label: { en: 'Extract Every Page Individually', hi: 'प्रत्येक पेज अलग निकालें' } },
          { value: 'odd', label: { en: 'Extract Odd Pages Only', hi: 'केवल विषम पेज' } },
          { value: 'even', label: { en: 'Extract Even Pages Only', hi: 'केवल सम पेज' } },
          { value: 'bookmarks', label: { en: 'Split by Top-Level Bookmarks', hi: 'बुकमार्क से विभाजित करें' } },
          { value: 'max_size', label: { en: 'Split by Approximate File Size (KB)', hi: 'अनुमानित फाइल आकार से' } }
        ]
      },
      {
        key: 'expression',
        type: 'text',
        label: { en: 'Page Expression', hi: 'पेज रेंज' },
        defaultValue: '1-2',
        placeholder: '1-5,8,12-16'
      },
      {
        key: 'everyN',
        type: 'number',
        label: { en: 'Pages Per Chunk', hi: 'प्रति भाग पेज' },
        defaultValue: 2,
        min: 1,
        max: 200
      },
      {
        key: 'maxSizeKb',
        type: 'number',
        label: { en: 'Approximate Max Chunk Size (KB)', hi: 'अधिकतम भाग आकार (KB)' },
        defaultValue: 500,
        min: 50,
        max: 50000
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Bookmark splitting requires existing PDF outlines; size splitting estimates per-page byte contribution.',
      hi: 'बुकमार्क विभाजन के लिए दस्तावेज़ में बुकमार्क होना आवश्यक है।'
    },
    faqs: [
      {
        question: { en: 'How do custom page expressions work?', hi: 'कस्टम पेज रेंज कैसे काम करती है?' },
        answer: {
          en: 'Enter comma-separated pages or ranges like 1-3,5,8-10 to extract exactly those pages in order.',
          hi: 'अल्पविराम से अलग पेज या रेंज जैसे 1-3,5,8-10 दर्ज करें।'
        }
      }
    ],
    keywords: ['extract', 'separate', 'divide', 'pages', 'range', 'cut']
  },
  {
    id: 'organize-pdf',
    slug: 'organize-pdf',
    category: 'pdf',
    title: { en: 'Organize & Rotate PDF', hi: 'PDF पेज व्यवस्थित करें' },
    shortTitle: { en: 'Organize PDF', hi: 'पेज व्यवस्थित' },
    description: {
      en: 'Reorder, rotate, duplicate, reverse, crop, resize, add margins, remove blank or duplicate pages, build N-up sheets, booklets, and interleave front/back scans.',
      hi: 'पेज क्रम बदलें, घुमाएं, डुप्लिकेट करें, क्रॉप करें, खाली पेज हटाएं, N-up और बुकलेट लेआउट बनाएं।'
    },
    instructions: {
      en: 'Inspect page thumbnails, apply per-page rotations, deletions, or global transforms like reverse order, blank-page cleanup, booklet imposition, or scan interleaving.',
      hi: 'पेज थंबनेल देखें, पेज घुमाएं या हटाएं, या खाली पेज हटाने और बुकलेट जैसे विकल्प लागू करें।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['pdf'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 2, maxPages: 500 },
    engine: 'pdf-lib + pdfjs-dist / pikepdf',
    previewRenderer: 'pdf',
    workflowCompatible: true,
    relatedToolIds: ['merge-pdf', 'split-pdf', 'edit-pdf', 'compress-pdf'],
    configFields: [
      {
        key: 'layoutMode',
        type: 'select',
        label: { en: 'Layout Transform', hi: 'लेआउट परिवर्तन' },
        defaultValue: 'standard',
        options: [
          { value: 'standard', label: { en: 'Standard Reorder & Rotate', hi: 'सामान्य क्रम और रोटेशन' } },
          { value: 'reverse', label: { en: 'Reverse Page Order', hi: 'पेज क्रम उल्टा करें' } },
          { value: 'nup_2', label: { en: '2 Pages Per Sheet (N-up)', hi: '2 पेज प्रति शीट' } },
          { value: 'nup_4', label: { en: '4 Pages Per Sheet (N-up)', hi: '4 पेज प्रति शीट' } },
          { value: 'booklet', label: { en: 'Booklet Saddle-Stitch Imposition', hi: 'बुकलेट लेआउट' } },
          { value: 'interleave', label: { en: 'Interleave Front & Back Scans (2 PDFs)', hi: 'फ्रंट और बैक स्कैन मिलाएं' } }
        ]
      },
      {
        key: 'marginPt',
        type: 'number',
        label: { en: 'Add Page Margins (pt)', hi: 'पेज मार्जिन जोड़ें (pt)' },
        defaultValue: 0,
        min: 0,
        max: 144
      },
      {
        key: 'cropInsetPt',
        type: 'number',
        label: { en: 'Uniform Crop Inset (pt)', hi: 'पेज क्रॉप इनसेट (pt)' },
        defaultValue: 0,
        min: 0,
        max: 144
      },
      {
        key: 'removeBlankPages',
        type: 'boolean',
        label: { en: 'Detect & Remove Blank Pages', hi: 'खाली पेज पहचानें और हटाएं' },
        defaultValue: false
      },
      {
        key: 'removeDuplicatePages',
        type: 'boolean',
        label: { en: 'Detect & Remove Duplicate Pages', hi: 'डुप्लिकेट पेज हटाएं' },
        defaultValue: false
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Booklet imposition pads page count to a multiple of 4 with blank pages when required.',
      hi: 'बुकलेट लेआउट आवश्यकता होने पर पेज संख्या को 4 के गुणज तक खाली पेजों से पूरा करता है।'
    },
    faqs: [],
    keywords: ['rotate', 'reorder', 'crop', 'margins', 'nup', 'booklet', 'interleave', 'blank pages']
  },
  {
    id: 'compress-pdf',
    slug: 'compress-pdf',
    category: 'compression',
    title: { en: 'Compress & Optimize PDF', hi: 'PDF कंप्रेस और ऑप्टिमाइज़ करें' },
    shortTitle: { en: 'Compress PDF', hi: 'PDF कंप्रेस' },
    description: {
      en: 'Reduce PDF file size using lossless object deduplication, embedded image optimization, custom DPI/JPEG quality, grayscale, metadata removal, fast web linearization, and target size mode.',
      hi: 'लॉसलेस ऑप्टिमाइज़ेशन, इमेज DPI, ग्रेस्केल, मेटाडेटा हटाने और लक्ष्य आकार के साथ PDF का आकार घटाएं।'
    },
    instructions: {
      en: 'Choose a preset or enter a target file size in KB. CrownPrism preserves vector text and only downsamples embedded raster images when needed.',
      hi: 'प्रीसेट चुनें या KB में लक्ष्य आकार दर्ज करें। वेक्टर टेक्स्ट स्पष्ट रहता है।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['pdf'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 10, maxPages: 500 },
    engine: 'pikepdf + Pillow + QPDF',
    previewRenderer: 'comparison',
    workflowCompatible: true,
    relatedToolIds: ['compress-image', 'merge-pdf', 'pdf-to-pdfa', 'application-kit'],
    configFields: [
      {
        key: 'preset',
        type: 'select',
        label: { en: 'Compression Preset', hi: 'कंप्रेशन प्रीसेट' },
        defaultValue: 'balanced',
        options: [
          { value: 'lossless', label: { en: 'Lossless Structure & Stream Optimization', hi: 'लॉसलेस ऑप्टिमाइज़ेशन' } },
          { value: 'balanced', label: { en: 'Balanced (150 DPI, Quality 75)', hi: 'संतुलित (150 DPI)' } },
          { value: 'strong', label: { en: 'Strong (100 DPI, Quality 55)', hi: 'अधिक कंप्रेशन (100 DPI)' } },
          { value: 'custom', label: { en: 'Custom DPI & Target Size', hi: 'कस्टम DPI और लक्ष्य आकार' } }
        ]
      },
      {
        key: 'targetSizeKb',
        type: 'number',
        label: { en: 'Target Max Size (KB, 0 = preset)', hi: 'लक्ष्य अधिकतम आकार (KB)' },
        defaultValue: 0,
        min: 0,
        max: 50000
      },
      {
        key: 'imageDpi',
        type: 'number',
        label: { en: 'Embedded Image Max DPI', hi: 'इमेज अधिकतम DPI' },
        defaultValue: 150,
        min: 50,
        max: 300
      },
      {
        key: 'jpegQuality',
        type: 'range',
        label: { en: 'JPEG Quality', hi: 'JPEG गुणवत्ता' },
        defaultValue: 75,
        min: 20,
        max: 95,
        step: 5
      },
      {
        key: 'grayscale',
        type: 'boolean',
        label: { en: 'Convert Embedded Images to Grayscale', hi: 'ग्रेस्केल में बदलें' },
        defaultValue: false
      },
      {
        key: 'stripMetadata',
        type: 'boolean',
        label: { en: 'Remove Unnecessary Metadata', hi: 'मेटाडेटा हटाएं' },
        defaultValue: true
      },
      {
        key: 'linearize',
        type: 'boolean',
        label: { en: 'Linearize for Fast Web Viewing', hi: 'फास्ट वेब व्यू के लिए लीनियराइज़ करें' },
        defaultValue: true
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Text-only vector PDFs have limited compression headroom. Never fakes target size if vector streams exceed the limit.',
      hi: 'केवल वेक्टर टेक्स्ट वाली PDF का आकार सीमित सीमा तक ही घट सकता है।'
    },
    faqs: [],
    keywords: ['shrink', 'reduce', 'optimize', 'kb', 'mb', 'linearize', 'size']
  },
  {
    id: 'edit-pdf',
    slug: 'edit-pdf',
    category: 'pdf',
    title: { en: 'Professional PDF Editor', hi: 'प्रोफेशनल PDF संपादक' },
    shortTitle: { en: 'Edit PDF', hi: 'PDF एडिट' },
    description: {
      en: 'Full desktop-style PDF studio with page thumbnails, text overlays, images, freehand drawing, highlights, shapes, stamps, links, QR codes, headers/footers, watermarks, search, and permanent redaction.',
      hi: 'थंबनेल साइडबार, टेक्स्ट, चित्र, ड्रॉइंग, हाइलाइट, स्टैम्प, QR कोड, वॉटरमार्क और स्थायी रिडैक्शन वाला PDF संपादक।'
    },
    instructions: {
      en: 'Open any PDF in the multi-panel editor. Overlay annotations run locally; permanent redaction boxes are processed cleanly on the isolated redaction engine.',
      hi: 'किसी भी PDF को खोलें, ऑब्जेक्ट जोड़ें या रिडैक्शन क्षेत्र चुनें और सहेजें।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['pdf'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 1, maxPages: 300 },
    engine: 'pdfjs-dist + pdf-lib + pikepdf redaction',
    previewRenderer: 'pdf',
    workflowCompatible: false,
    relatedToolIds: ['redact-pdf', 'sign-pdf', 'organize-pdf', 'compress-pdf'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'Overlay text adds new PDF text elements without claiming to reflow embedded legacy streams; use Permanent Redaction to remove underlying sensitive data.',
      hi: 'ओवरले टेक्स्ट नया टेक्स्ट जोड़ता है; संवेदनशील डेटा को स्थायी रूप से हटाने के लिए स्थायी रिडैक्शन चुनें।'
    },
    faqs: [],
    keywords: ['annotate', 'draw', 'highlight', 'watermark', 'header', 'footer', 'qr', 'stamp', 'editor']
  },
  {
    id: 'redact-pdf',
    slug: 'redact-pdf',
    category: 'privacy',
    title: { en: 'Permanent PDF Redaction', hi: 'स्थायी PDF रिडैक्शन' },
    shortTitle: { en: 'Redact PDF', hi: 'PDF रिडैक्ट' },
    description: {
      en: 'Permanently remove sensitive text and visual regions from PDFs so they cannot be recovered via text extraction, object inspection, or image extraction.',
      hi: 'संवेदनशील टेक्स्ट और क्षेत्रों को PDF से स्थायी रूप से मिटाएं ताकि उन्हें पुनः प्राप्त न किया जा सके।'
    },
    instructions: {
      en: 'Specify exact sensitive terms or draw visual redaction boxes on pages. CrownPrism physically strips underlying content streams and verifies non-recoverability.',
      hi: 'संवेदनशील शब्द दर्ज करें या पेज पर क्षेत्र चुनें। सिस्टम सत्यापन करता है कि डेटा पूरी तरह हट गया है।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['pdf'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 1, maxPages: 300 },
    engine: 'pikepdf + pdfplumber + pypdfium2 + Pillow',
    previewRenderer: 'pdf',
    workflowCompatible: true,
    relatedToolIds: ['edit-pdf', 'pdf-metadata', 'protect-pdf', 'compare-pdf'],
    configFields: [
      {
        key: 'terms',
        type: 'text',
        label: { en: 'Terms to Permanently Redact (comma-separated)', hi: 'हटाए जाने वाले शब्द (अल्पविराम से अलग)' },
        defaultValue: '',
        placeholder: 'CONFIDENTIAL, 123-45-6789'
      },
      {
        key: 'caseSensitive',
        type: 'boolean',
        label: { en: 'Case-Sensitive Match', hi: 'केस-संवेदनशील मिलान' },
        defaultValue: false
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Pages with overlapping raster graphics inside redacted boxes scrub raster regions cleanly and verify zero recoverable text matches.',
      hi: 'रिडैक्ट किए गए क्षेत्रों का टेक्स्ट और पिक्सेल दोनों स्थायी रूप से हटाए जाते हैं।'
    },
    faqs: [],
    keywords: ['sanitize', 'blackout', 'privacy', 'remove text', 'sensitive', 'pii']
  },
  {
    id: 'pdf-to-word',
    slug: 'pdf-to-word',
    category: 'pdf',
    title: { en: 'PDF to Word (DOCX)', hi: 'PDF से Word (DOCX)' },
    shortTitle: { en: 'PDF to Word', hi: 'PDF से Word' },
    description: {
      en: 'Convert digital PDFs into editable Word (.docx) documents preserving paragraphs, headings, tables, and embedded images, with editable or visual-fidelity modes.',
      hi: 'डिजिटल PDF को संपादन योग्य Word (.docx) दस्तावेज़ में बदलें, जिसमें पैराग्राफ, तालिकाएं और चित्र सुरक्षित रहें।'
    },
    instructions: {
      en: 'Upload a PDF and choose Editable Reconstruction (best for editing text/tables) or Visual Fidelity mode. For scanned PDFs, run Crown OCR first.',
      hi: 'PDF अपलोड करें और संपादन योग्य या विजुअल मोड चुनें। स्कैन किए गए PDF के लिए पहले OCR चलाएं।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['docx'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 5, maxPages: 300 },
    engine: 'pdfplumber + pypdfium2 + python-docx',
    previewRenderer: 'document',
    workflowCompatible: true,
    relatedToolIds: ['word-to-pdf', 'pdf-to-excel', 'ocr', 'edit-document'],
    configFields: [
      {
        key: 'mode',
        type: 'select',
        label: { en: 'Conversion Strategy', hi: 'रूपांतरण रणनीति' },
        defaultValue: 'editable',
        options: [
          { value: 'editable', label: { en: 'Editable Reconstruction (Paragraphs & Tables)', hi: 'संपादन योग्य पुनर्निर्माण' } },
          { value: 'visual', label: { en: 'Visual Page Fidelity (Rendered Pages + Text)', hi: 'विजुअल फिडेलिटी मोड' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Scanned image-only PDFs contain no digital text layer; use Crown OCR before DOCX conversion. Complex magazine layouts may shift spacing.',
      hi: 'स्कैन की गई PDF के लिए पहले OCR आवश्यक है।'
    },
    faqs: [],
    keywords: ['docx', 'doc', 'word', 'convert', 'editable']
  },
  {
    id: 'word-to-pdf',
    slug: 'word-to-pdf',
    category: 'word',
    title: { en: 'Word to PDF', hi: 'Word से PDF' },
    shortTitle: { en: 'Word to PDF', hi: 'Word से PDF' },
    description: {
      en: 'Convert DOCX, DOC, ODT, and RTF documents into clean, standards-compliant PDF files without uploading to third-party clouds.',
      hi: 'DOCX, DOC, ODT और RTF दस्तावेज़ों को सुरक्षित रूप से PDF में बदलें।'
    },
    instructions: {
      en: 'Select a Word or OpenDocument file, pick paper size and margins, and convert to PDF.',
      hi: 'Word या ODT फाइल चुनें, पेपर आकार चुनें और PDF में बदलें।'
    },
    inputFormats: ['docx', 'doc', 'odt', 'rtf'],
    outputFormats: ['pdf'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 10 },
    engine: 'LibreOffice headless / python-docx + odfpy + ReportLab',
    previewRenderer: 'pdf',
    workflowCompatible: true,
    relatedToolIds: ['pdf-to-word', 'office-to-pdf', 'merge-pdf', 'create-document'],
    configFields: [
      {
        key: 'paperSize',
        type: 'select',
        label: { en: 'Page Size', hi: 'पेज आकार' },
        defaultValue: 'a4',
        options: [
          { value: 'a4', label: { en: 'A4', hi: 'A4' } },
          { value: 'letter', label: { en: 'Letter', hi: 'लेटर' } },
          { value: 'legal', label: { en: 'Legal', hi: 'लीगल' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Macros are never executed. When LibreOffice is installed (Docker deployment), full OOXML layout fidelity is used; otherwise the native Python engine renders paragraphs, headings, tables, and embedded images.',
      hi: 'सुरक्षा के लिए मैक्रोज़ कभी निष्पादित नहीं किए जाते।'
    },
    faqs: [],
    keywords: ['docx', 'doc', 'odt', 'rtf', 'pdf', 'office']
  },
  {
    id: 'pdf-to-excel',
    slug: 'pdf-to-excel',
    category: 'excel',
    title: { en: 'PDF to Excel (XLSX / CSV)', hi: 'PDF से Excel (XLSX / CSV)' },
    shortTitle: { en: 'PDF to Excel', hi: 'PDF से Excel' },
    description: {
      en: 'Detect and extract structured tables from PDF pages into formatted Excel (.xlsx) workbooks or CSV files.',
      hi: 'PDF पेजों से संरचित तालिकाएं पहचानें और उन्हें Excel (.xlsx) या CSV में निकालें।'
    },
    instructions: {
      en: 'Upload a PDF containing tables. CrownPrism extracts each detected table cleanly into worksheets.',
      hi: 'तालिकाओं वाली PDF अपलोड करें और Excel वर्कबुक डाउनलोड करें।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['xlsx', 'csv'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 5, maxPages: 200 },
    engine: 'pdfplumber + openpyxl',
    previewRenderer: 'spreadsheet',
    workflowCompatible: true,
    relatedToolIds: ['crown-sheets', 'pdf-to-word', 'pdf-extract'],
    configFields: [
      {
        key: 'outputFormat',
        type: 'select',
        label: { en: 'Output Format', hi: 'आउटपुट प्रारूप' },
        defaultValue: 'xlsx',
        options: [
          { value: 'xlsx', label: { en: 'Excel Workbook (.xlsx)', hi: 'Excel (.xlsx)' } },
          { value: 'csv', label: { en: 'Comma-Separated Values (.csv)', hi: 'CSV (.csv)' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Borderless irregular layouts may require manual column review after extraction.',
      hi: 'बिना बॉर्डर वाली जटिल तालिकाओं की जांच आवश्यक हो सकती है।'
    },
    faqs: [],
    keywords: ['xlsx', 'csv', 'table', 'spreadsheet', 'extract tables']
  },
  {
    id: 'pdf-to-powerpoint',
    slug: 'pdf-to-powerpoint',
    category: 'powerpoint',
    title: { en: 'PDF to PowerPoint (PPTX)', hi: 'PDF से PowerPoint (PPTX)' },
    shortTitle: { en: 'PDF to PPTX', hi: 'PDF से PPTX' },
    description: {
      en: 'Convert PDF pages into editable PowerPoint (.pptx) decks with extracted text frames or crisp slide renders.',
      hi: 'PDF पेजों को PowerPoint (.pptx) स्लाइड प्रेजेंटेशन में बदलें।'
    },
    instructions: {
      en: 'Upload a PDF, choose editable text reconstruction or visual slide mode, and download your PPTX presentation.',
      hi: 'PDF अपलोड करें और PPTX प्रेजेंटेशन डाउनलोड करें।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['pptx'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 5, maxPages: 150 },
    engine: 'pdfplumber + pypdfium2 + python-pptx',
    previewRenderer: 'slides',
    workflowCompatible: true,
    relatedToolIds: ['crown-slides', 'office-to-pdf', 'pdf-to-jpg'],
    configFields: [
      {
        key: 'mode',
        type: 'select',
        label: { en: 'Slide Mode', hi: 'स्लाइड मोड' },
        defaultValue: 'editable',
        options: [
          { value: 'editable', label: { en: 'Editable Text Slides', hi: 'संपादन योग्य टेक्स्ट स्लाइड' } },
          { value: 'visual', label: { en: 'High-Fidelity Rendered Slides', hi: 'विजुअल स्लाइड' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Complex vector charts render accurately in visual mode; editable mode extracts selectable text blocks.',
      hi: 'जटिल वेक्टर चार्ट विजुअल मोड में सटीक दिखते हैं।'
    },
    faqs: [],
    keywords: ['pptx', 'slides', 'presentation', 'powerpoint']
  },
  {
    id: 'office-to-pdf',
    slug: 'office-to-pdf',
    category: 'pdf',
    title: { en: 'Universal Document to PDF', hi: 'यूनिवर्सल डॉक्यूमेंट से PDF' },
    shortTitle: { en: 'Docs to PDF', hi: 'डॉक से PDF' },
    description: {
      en: 'Convert DOCX, DOC, XLSX, XLS, PPTX, PPT, ODT, ODS, ODP, TXT, RTF, CSV, HTML, Markdown, and EPUB into clean PDFs.',
      hi: 'Office, HTML, Markdown, CSV, TXT, RTF और EPUB फाइलों को PDF में बदलें।'
    },
    instructions: {
      en: 'Drop any supported office, text, web, or ebook file to generate a printable PDF with configurable page size.',
      hi: 'कोई भी समर्थित दस्तावेज़ चुनें और PDF बनाएं।'
    },
    inputFormats: ['docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'txt', 'rtf', 'csv', 'html', 'md', 'epub'],
    outputFormats: ['pdf'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 10 },
    engine: 'LibreOffice / python-docx / openpyxl / python-pptx / odfpy / ReportLab',
    previewRenderer: 'pdf',
    workflowCompatible: true,
    relatedToolIds: ['word-to-pdf', 'jpg-to-pdf', 'merge-pdf', 'compress-pdf'],
    configFields: [
      {
        key: 'paperSize',
        type: 'select',
        label: { en: 'Paper Size', hi: 'पेपर आकार' },
        defaultValue: 'a4',
        options: [
          { value: 'a4', label: { en: 'A4', hi: 'A4' } },
          { value: 'letter', label: { en: 'Letter', hi: 'लेटर' } },
          { value: 'legal', label: { en: 'Legal', hi: 'लीगल' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'External remote scripts/images in HTML and EPUB are stripped to prevent SSRF.',
      hi: 'सुरक्षा के लिए बाहरी स्क्रिप्ट हटा दी जाती हैं।'
    },
    faqs: [],
    keywords: ['excel to pdf', 'ppt to pdf', 'html to pdf', 'markdown to pdf', 'epub to pdf', 'csv to pdf', 'txt to pdf']
  },
  {
    id: 'pdf-to-jpg',
    slug: 'pdf-to-jpg',
    category: 'pdf',
    title: { en: 'PDF to Images (JPG / PNG / WebP / TIFF)', hi: 'PDF से इमेज (JPG / PNG / WebP)' },
    shortTitle: { en: 'PDF to JPG', hi: 'PDF से JPG' },
    description: {
      en: 'Render PDF pages into crisp JPG, PNG, WebP, or multi-page TIFF images at custom DPI with page selection and ZIP packaging.',
      hi: 'कस्टम DPI पर PDF पेजों को JPG, PNG, WebP या TIFF छवियों में बदलें।'
    },
    instructions: {
      en: 'Choose output image format, DPI (72 to 300), background color, and optional page ranges. Multi-page results package neatly into a ZIP.',
      hi: 'इमेज प्रारूप, DPI और पेज रेंज चुनें और डाउनलोड करें।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['jpg', 'png', 'webp', 'tiff', 'zip'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 1, maxPages: 200 },
    engine: 'pdfjs-dist (browser) / pypdfium2 + Pillow (server)',
    previewRenderer: 'image',
    workflowCompatible: true,
    relatedToolIds: ['jpg-to-pdf', 'pdf-extract', 'compress-image', 'resize-image'],
    configFields: [
      {
        key: 'format',
        type: 'select',
        label: { en: 'Image Format', hi: 'इमेज प्रारूप' },
        defaultValue: 'jpg',
        options: [
          { value: 'jpg', label: { en: 'JPEG (.jpg)', hi: 'JPEG (.jpg)' } },
          { value: 'png', label: { en: 'PNG (.png)', hi: 'PNG (.png)' } },
          { value: 'webp', label: { en: 'WebP (.webp)', hi: 'WebP (.webp)' } },
          { value: 'tiff', label: { en: 'Multi-Page TIFF (Server)', hi: 'TIFF (सर्वर)' } }
        ]
      },
      {
        key: 'dpi',
        type: 'select',
        label: { en: 'Render Resolution (DPI)', hi: 'रिज़ॉल्यूशन (DPI)' },
        defaultValue: '150',
        options: [
          { value: '72', label: { en: '72 DPI (Screen)', hi: '72 DPI (स्क्रीन)' } },
          { value: '150', label: { en: '150 DPI (Standard)', hi: '150 DPI (मानक)' } },
          { value: '200', label: { en: '200 DPI (High)', hi: '200 DPI (उच्च)' } },
          { value: '300', label: { en: '300 DPI (Print)', hi: '300 DPI (प्रिंट)' } }
        ]
      },
      {
        key: 'pages',
        type: 'text',
        label: { en: 'Pages (leave blank for all)', hi: 'पेज (सभी के लिए खाली छोड़ें)' },
        defaultValue: '',
        placeholder: '1-3,5'
      },
      {
        key: 'quality',
        type: 'range',
        label: { en: 'Quality', hi: 'गुणवत्ता' },
        defaultValue: 88,
        min: 30,
        max: 100,
        step: 2
      }
    ],
    status: 'ready',
    limitations: {
      en: 'TIFF output runs on the temporary server worker; JPG/PNG/WebP run directly on your device.',
      hi: 'JPG, PNG और WebP सीधे आपके डिवाइस पर चलते हैं।'
    },
    faqs: [],
    keywords: ['render', 'export images', 'pdf to png', 'pdf to webp', 'pdf to tiff']
  },
  {
    id: 'jpg-to-pdf',
    slug: 'jpg-to-pdf',
    category: 'pdf',
    title: { en: 'Images to PDF', hi: 'इमेज से PDF' },
    shortTitle: { en: 'JPG to PDF', hi: 'JPG से PDF' },
    description: {
      en: 'Convert JPG, PNG, WebP, BMP, GIF, SVG, TIFF, AVIF, and HEIC images into a single PDF with paper size, orientation, and margin controls.',
      hi: 'JPG, PNG, WebP, BMP, TIFF, SVG और अन्य छवियों को एक PDF में बदलें।'
    },
    instructions: {
      en: 'Add one or more images, arrange their order, pick page size, orientation, and margins, then generate your PDF.',
      hi: 'एक या अधिक छवियां जोड़ें, क्रम तय करें और PDF बनाएं।'
    },
    inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'svg', 'tiff', 'avif', 'heic', 'heif'],
    outputFormats: ['pdf'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 100 },
    engine: 'pdf-lib (browser) / Pillow + ReportLab (server)',
    previewRenderer: 'pdf',
    workflowCompatible: true,
    relatedToolIds: ['pdf-to-jpg', 'merge-pdf', 'compress-pdf', 'application-kit'],
    configFields: [
      {
        key: 'paperSize',
        type: 'select',
        label: { en: 'Page Size', hi: 'पेज आकार' },
        defaultValue: 'a4',
        options: [
          { value: 'fit', label: { en: 'Fit to Each Image Size', hi: 'इमेज के बराबर' } },
          { value: 'a4', label: { en: 'A4', hi: 'A4' } },
          { value: 'letter', label: { en: 'US Letter', hi: 'लेटर' } },
          { value: 'legal', label: { en: 'Legal', hi: 'लीगल' } }
        ]
      },
      {
        key: 'orientation',
        type: 'select',
        label: { en: 'Orientation', hi: 'अभिविन्यास' },
        defaultValue: 'auto',
        options: [
          { value: 'auto', label: { en: 'Auto per Image', hi: 'स्वचालित' } },
          { value: 'portrait', label: { en: 'Portrait', hi: 'पोर्ट्रेट' } },
          { value: 'landscape', label: { en: 'Landscape', hi: 'लैंडस्केप' } }
        ]
      },
      {
        key: 'marginPt',
        type: 'number',
        label: { en: 'Margin (pt)', hi: 'मार्जिन (pt)' },
        defaultValue: 24,
        min: 0,
        max: 144
      }
    ],
    status: 'ready',
    limitations: {
      en: 'TIFF and HEIC inputs route to the temporary server engine when browser decoding is unavailable.',
      hi: 'TIFF और HEIC फाइलों के लिए सर्वर इंजन का उपयोग किया जा सकता है।'
    },
    faqs: [],
    keywords: ['png to pdf', 'webp to pdf', 'photos to pdf', 'heic to pdf', 'svg to pdf']
  },
  {
    id: 'pdf-to-text',
    slug: 'pdf-to-text',
    category: 'pdf',
    title: { en: 'PDF to Text / Markdown / HTML', hi: 'PDF से टेक्स्ट / Markdown / HTML' },
    shortTitle: { en: 'PDF to Text', hi: 'PDF से टेक्स्ट' },
    description: {
      en: 'Extract selectable text from PDF documents into clean TXT, structured Markdown, HTML, or CSV.',
      hi: 'PDF से टेक्स्ट को TXT, Markdown, HTML या CSV में निकालें।'
    },
    instructions: {
      en: 'Select a PDF and pick your desired text export format. Runs directly on your device for digital PDFs.',
      hi: 'PDF चुनें और TXT, Markdown या HTML प्रारूप में निर्यात करें।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['txt', 'md', 'html', 'csv'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 5, maxPages: 500 },
    engine: 'pdfjs-dist / pdfplumber',
    previewRenderer: 'text',
    workflowCompatible: true,
    relatedToolIds: ['ocr', 'pdf-to-word', 'pdf-extract'],
    configFields: [
      {
        key: 'format',
        type: 'select',
        label: { en: 'Output Format', hi: 'आउटपुट प्रारूप' },
        defaultValue: 'txt',
        options: [
          { value: 'txt', label: { en: 'Plain Text (.txt)', hi: 'टेक्स्ट (.txt)' } },
          { value: 'md', label: { en: 'Markdown (.md)', hi: 'मार्कडाउन (.md)' } },
          { value: 'html', label: { en: 'Clean HTML (.html)', hi: 'HTML (.html)' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Scanned image PDFs have no embedded text; run Crown OCR instead.',
      hi: 'स्कैन किए गए PDF के लिए Crown OCR का उपयोग करें।'
    },
    faqs: [],
    keywords: ['extract text', 'markdown', 'html', 'copy text']
  },
  {
    id: 'pdf-extract',
    slug: 'pdf-extract',
    category: 'pdf',
    title: { en: 'Extract PDF Images, Tables & Attachments', hi: 'PDF चित्र, तालिका और अटैचमेंट निकालें' },
    shortTitle: { en: 'Extract Assets', hi: 'एसेट्स निकालें' },
    description: {
      en: 'Extract all embedded raster images at original resolution, pull structured tables, and safely inspect or export embedded PDF attachments.',
      hi: 'PDF से सभी मूल-गुणवत्ता वाले चित्र, तालिकाएं और अटैचमेंट सुरक्षित रूप से निकालें।'
    },
    instructions: {
      en: 'Upload a PDF and select whether to extract embedded images, structured tables, or embedded file attachments.',
      hi: 'PDF अपलोड करें और निकालने के लिए चित्र, तालिका या अटैचमेंट चुनें।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['zip', 'csv', 'json'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 1, maxPages: 300 },
    engine: 'pikepdf + pdfplumber + Pillow',
    previewRenderer: 'text',
    workflowCompatible: true,
    relatedToolIds: ['pdf-to-jpg', 'pdf-to-excel', 'pdf-metadata'],
    configFields: [
      {
        key: 'assetType',
        type: 'select',
        label: { en: 'What to Extract', hi: 'क्या निकालें' },
        defaultValue: 'images',
        options: [
          { value: 'images', label: { en: 'Embedded Images (Original Resolution ZIP)', hi: 'एम्बेडेड चित्र (ZIP)' } },
          { value: 'tables', label: { en: 'Structured Tables (JSON + CSV ZIP)', hi: 'संरचित तालिकाएं' } },
          { value: 'attachments', label: { en: 'Embedded Attachments (Safe ZIP)', hi: 'अटैचमेंट (सुरक्षित ZIP)' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Executable attachment extensions are flagged during extraction and never auto-opened.',
      hi: 'अटैचमेंट कभी स्वचालित रूप से निष्पादित नहीं किए जाते।'
    },
    faqs: [],
    keywords: ['extract images', 'attachments', 'tables', 'embedded']
  },
  {
    id: 'pdf-to-pdfa',
    slug: 'pdf-to-pdfa',
    category: 'pdf',
    title: { en: 'PDF/A Archival & PDF Repair', hi: 'PDF/A और PDF रिपेयर' },
    shortTitle: { en: 'Repair & PDF/A', hi: 'रिपेयर / PDF/A' },
    description: {
      en: 'Validate PDF structure, repair recoverable damaged cross-reference tables, and generate archival PDF/A-2b compliant metadata with a validation report.',
      hi: 'क्षतिग्रस्त PDF की मरम्मत करें, संरचना सत्यापित करें और PDF/A मेटाडेटा जोड़ें।'
    },
    instructions: {
      en: 'Upload a PDF to run QPDF structural validation, repair recoverable errors, or package archival PDF/A metadata.',
      hi: 'PDF अपलोड करें और सत्यापन या रिपेयर चलाएं।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['pdf'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 1, maxPages: 500 },
    engine: 'pikepdf (QPDF C++)',
    previewRenderer: 'text',
    workflowCompatible: true,
    relatedToolIds: ['compress-pdf', 'pdf-metadata'],
    configFields: [
      {
        key: 'operation',
        type: 'select',
        label: { en: 'Mode', hi: 'मोड' },
        defaultValue: 'repair',
        options: [
          { value: 'repair', label: { en: 'Repair & Validate Structure', hi: 'मरम्मत और सत्यापन' } },
          { value: 'pdfa', label: { en: 'Convert to Archival PDF/A-2b Metadata', hi: 'PDF/A रूपांतरण' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Severely truncated files missing page streams cannot be reconstructed; exact QPDF warnings are returned.',
      hi: 'गंभीर रूप से अधूरी फाइलें पुनः निर्मित नहीं की जा सकतीं।'
    },
    faqs: [],
    keywords: ['repair', 'fix pdf', 'validate', 'pdfa', 'archive']
  },
  {
    id: 'protect-pdf',
    slug: 'protect-pdf',
    category: 'privacy',
    title: { en: 'Protect PDF with Password', hi: 'PDF को पासवर्ड से सुरक्षित करें' },
    shortTitle: { en: 'Protect PDF', hi: 'PDF पासवर्ड' },
    description: {
      en: 'Encrypt PDF documents using modern AES-256 encryption with customizable print, copy, and modification permissions.',
      hi: 'आधुनिक AES-256 एन्क्रिप्शन और अनुमतियों के साथ PDF सुरक्षित करें।'
    },
    instructions: {
      en: 'Set a strong open password and optional owner permissions. Passwords stay strictly in volatile memory for the encryption operation and are never logged.',
      hi: 'मजबूत पासवर्ड सेट करें। पासवर्ड कभी लॉग या सहेजा नहीं जाता।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['pdf'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 1, maxPages: 500 },
    engine: 'pikepdf (QPDF AES-256 R=6)',
    previewRenderer: 'pdf',
    workflowCompatible: true,
    relatedToolIds: ['unlock-pdf', 'redact-pdf', 'pdf-metadata'],
    configFields: [
      {
        key: 'userPassword',
        type: 'password',
        label: { en: 'Document Open Password', hi: 'दस्तावेज़ खोलने का पासवर्ड' },
        defaultValue: '',
        placeholder: 'Enter password'
      },
      {
        key: 'ownerPassword',
        type: 'password',
        label: { en: 'Owner Permissions Password (optional)', hi: 'मालिक पासवर्ड (वैकल्पिक)' },
        defaultValue: '',
        placeholder: 'Defaults to open password'
      },
      {
        key: 'allowPrint',
        type: 'boolean',
        label: { en: 'Allow Printing', hi: 'प्रिंटिंग की अनुमति दें' },
        defaultValue: true
      },
      {
        key: 'allowCopy',
        type: 'boolean',
        label: { en: 'Allow Text Copying', hi: 'टेक्स्ट कॉपी की अनुमति दें' },
        defaultValue: false
      },
      {
        key: 'allowModify',
        type: 'boolean',
        label: { en: 'Allow Editing & Annotations', hi: 'संपादन की अनुमति दें' },
        defaultValue: false
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Credentials are never stored; if you lose your password, CrownPrism cannot recover the encrypted PDF.',
      hi: 'पासवर्ड खो जाने पर दस्तावेज़ पुनः प्राप्त नहीं किया जा सकता।'
    },
    faqs: [],
    keywords: ['encrypt', 'lock', 'password', 'aes256', 'permissions']
  },
  {
    id: 'unlock-pdf',
    slug: 'unlock-pdf',
    category: 'privacy',
    title: { en: 'Unlock PDF (Authorized)', hi: 'PDF अनलॉक करें (अधिकृत)' },
    shortTitle: { en: 'Unlock PDF', hi: 'PDF अनलॉक' },
    description: {
      en: 'Open an encrypted PDF using your valid password and save an authorized unlocked copy or change its password.',
      hi: 'अपने सही पासवर्ड का उपयोग करके एन्क्रिप्टेड PDF खोलें और अनलॉक कॉपी सहेजें।'
    },
    instructions: {
      en: 'Upload your encrypted PDF and enter its authorized password. Optionally provide a new password to re-encrypt instead of unlocking.',
      hi: 'अपनी PDF अपलोड करें और सही पासवर्ड दर्ज करें।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['pdf'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 1, maxPages: 500 },
    engine: 'pikepdf (QPDF)',
    previewRenderer: 'pdf',
    workflowCompatible: false,
    relatedToolIds: ['protect-pdf', 'pdf-metadata', 'edit-pdf'],
    configFields: [
      {
        key: 'password',
        type: 'password',
        label: { en: 'Current PDF Password', hi: 'वर्तमान PDF पासवर्ड' },
        defaultValue: '',
        placeholder: 'Enter authorized password'
      },
      {
        key: 'newPassword',
        type: 'password',
        label: { en: 'New Password (leave empty to save unlocked)', hi: 'नया पासवर्ड (अनलॉक के लिए खाली छोड़ें)' },
        defaultValue: '',
        placeholder: 'Optional new password'
      }
    ],
    status: 'ready',
    limitations: {
      en: 'CrownPrism strictly requires the valid password and never performs password guessing, cracking, or bypass.',
      hi: 'केवल वैध पासवर्ड के साथ ही अनलॉक किया जाता है; पासवर्ड क्रैकिंग समर्थित नहीं है।'
    },
    faqs: [],
    keywords: ['decrypt', 'remove password', 'change password', 'open encrypted']
  },
  {
    id: 'pdf-metadata',
    slug: 'pdf-metadata',
    category: 'privacy',
    title: { en: 'Inspect & Remove Metadata / EXIF', hi: 'मेटाडेटा और EXIF जांचें/हटाएं' },
    shortTitle: { en: 'Clean Metadata', hi: 'मेटाडेटा हटाएं' },
    description: {
      en: 'Inspect document properties, embedded attachments, digital signatures, and camera EXIF GPS tags, then strip sensitive metadata cleanly.',
      hi: 'दस्तावेज़ गुण, EXIF GPS डेटा और डिजिटल हस्ताक्षर जांचें तथा संवेदनशील मेटाडेटा हटाएं।'
    },
    instructions: {
      en: 'Upload a PDF or image to view every detected metadata tag and download a stripped privacy-clean copy.',
      hi: 'मेटाडेटा देखने और साफ प्रति डाउनलोड करने के लिए PDF या इमेज चुनें।'
    },
    inputFormats: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'tiff'],
    outputFormats: ['pdf', 'jpg', 'png', 'webp'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 10 },
    engine: 'pikepdf + Pillow + cryptography',
    previewRenderer: 'text',
    workflowCompatible: true,
    relatedToolIds: ['redact-pdf', 'protect-pdf', 'compress-pdf'],
    configFields: [
      {
        key: 'removeAnnotations',
        type: 'boolean',
        label: { en: 'Remove PDF Annotations & Comments', hi: 'PDF एनोटेशन हटाएं' },
        defaultValue: false
      },
      {
        key: 'flattenForms',
        type: 'boolean',
        label: { en: 'Flatten Interactive Form Fields', hi: 'फॉर्म फ़ील्ड फ्लैट करें' },
        defaultValue: false
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Modifying a digitally signed PDF invalidates existing cryptographic signatures.',
      hi: 'डिजिटल रूप से हस्ताक्षरित PDF बदलने से मौजूदा हस्ताक्षर अमान्य हो जाएंगे।'
    },
    faqs: [],
    keywords: ['exif', 'gps', 'strip', 'properties', 'privacy', 'flatten', 'signatures']
  },
  {
    id: 'compare-pdf',
    slug: 'compare-pdf',
    category: 'privacy',
    title: { en: 'Compare Two PDFs', hi: 'दो PDF की तुलना करें' },
    shortTitle: { en: 'Compare PDF', hi: 'PDF तुलना' },
    description: {
      en: 'Detect text additions, deletions, and visual pixel differences across two versions of a PDF document side-by-side.',
      hi: 'दो PDF संस्करणों के बीच टेक्स्ट और दृश्य अंतर पहचानें।'
    },
    instructions: {
      en: 'Upload the original PDF and the revised PDF to view page-by-page text diffs and highlighted visual difference renders.',
      hi: 'मूल और संशोधित PDF अपलोड करें और पेज-दर-पेज अंतर देखें।'
    },
    inputFormats: ['pdf'],
    outputFormats: ['json'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 2, maxPages: 100 },
    engine: 'pdfplumber + pypdfium2 + Pillow + difflib',
    previewRenderer: 'comparison',
    workflowCompatible: false,
    relatedToolIds: ['redact-pdf', 'edit-pdf', 'pdf-metadata'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'Compares pages pairwise by index; inserted pages shift subsequent page indices.',
      hi: 'पेजों की तुलना क्रम संख्या के अनुसार की जाती है।'
    },
    faqs: [],
    keywords: ['diff', 'changes', 'compare', 'audit', 'revision']
  },
  {
    id: 'sign-pdf',
    slug: 'sign-pdf',
    category: 'pdf',
    title: { en: 'Sign PDF & Fillable Forms', hi: 'PDF हस्ताक्षर और फॉर्म' },
    shortTitle: { en: 'Sign & Forms', hi: 'हस्ताक्षर और फॉर्म' },
    description: {
      en: 'Draw, type, or upload signatures with background cleanup, insert dates/initials/checkboxes, fill or create fillable PDF forms, and flatten exports.',
      hi: 'हस्ताक्षर बनाएं या अपलोड करें, भरने योग्य PDF फॉर्म बनाएं या भरें और निर्यात करें।'
    },
    instructions: {
      en: 'Place visual signatures, initials, dates, or interactive form fields onto any page. Visual signatures are clearly distinguished from certificate-backed digital signatures.',
      hi: 'पेज पर हस्ताक्षर, दिनांक या फॉर्म फ़ील्ड रखें और डाउनलोड करें।'
    },
    inputFormats: ['pdf', 'png', 'jpg'],
    outputFormats: ['pdf'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 1, maxPages: 200 },
    engine: 'pdf-lib + pdfjs-dist',
    previewRenderer: 'pdf',
    workflowCompatible: false,
    relatedToolIds: ['edit-pdf', 'protect-pdf', 'application-kit'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'Visual signatures placed on canvas are electronic visual marks, not PKI X.509 cryptographic certificates.',
      hi: 'विजुअल हस्ताक्षर प्रमाणपत्र-आधारित डिजिटल हस्ताक्षर से अलग होते हैं।'
    },
    faqs: [],
    keywords: ['signature', 'esign', 'fillable form', 'acroform', 'initials', 'flatten']
  },
  {
    id: 'create-document',
    slug: 'create-document',
    category: 'word',
    title: { en: 'Crown Docs — Document Editor', hi: 'Crown Docs — दस्तावेज़ संपादक' },
    shortTitle: { en: 'Crown Docs', hi: 'Crown Docs' },
    description: {
      en: 'Full Word-style document editor with templates (Resume, Letter, Report, Invoice, Academic, Application), rich formatting, tables, images, page setup, and DOCX/PDF/ODT/HTML/MD/TXT/RTF export.',
      hi: 'रिज्यूमे, पत्र, रिपोर्ट और चालान टेम्पलेट के साथ पूर्ण Word-शैली संपादक। DOCX, PDF, ODT, HTML, MD और TXT में निर्यात करें।'
    },
    instructions: {
      en: 'Start from a blank page, pick a professional template, or import an existing DOCX/Markdown/HTML file. Export in any supported document format with no account required.',
      hi: 'खाली दस्तावेज़ या टेम्पलेट चुनें, संपादित करें और बिना लॉगिन के DOCX या PDF में डाउनलोड करें।'
    },
    inputFormats: ['docx', 'odt', 'html', 'md', 'txt', 'rtf'],
    outputFormats: ['docx', 'pdf', 'odt', 'html', 'md', 'txt', 'rtf'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 1 },
    engine: 'Tiptap + docx + mammoth + ReportLab/odfpy',
    previewRenderer: 'document',
    workflowCompatible: false,
    relatedToolIds: ['edit-document', 'word-to-pdf', 'crown-sheets', 'crown-slides'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'Importing complex legacy DOCX preserves original upload for download and notifies when advanced Word-only features like SmartArt are simplified.',
      hi: 'मूल आयातित DOCX हमेशा डाउनलोड के लिए उपलब्ध रहता है।'
    },
    faqs: [],
    keywords: ['word', 'docs', 'writer', 'resume', 'invoice', 'letter', 'docx', 'editor']
  },
  {
    id: 'edit-document',
    slug: 'edit-document',
    category: 'word',
    title: { en: 'Edit DOCX & Documents', hi: 'DOCX और दस्तावेज़ संपादित करें' },
    shortTitle: { en: 'Edit Document', hi: 'दस्तावेज़ एडिट' },
    description: {
      en: 'Open existing DOCX, ODT, HTML, Markdown, RTF, or TXT documents in Crown Docs, edit safely while keeping the original available, and export cleanly.',
      hi: 'मौजूदा DOCX, ODT, HTML या Markdown फाइल खोलें और सुरक्षित रूप से संपादित करें।'
    },
    instructions: {
      en: 'Upload a document to load it into the Crown Docs editor with full formatting, tables, headings, find & replace, and multi-format export.',
      hi: 'दस्तावेज़ अपलोड करें और Crown Docs में संपादित करें।'
    },
    inputFormats: ['docx', 'odt', 'html', 'md', 'txt', 'rtf'],
    outputFormats: ['docx', 'pdf', 'odt', 'html', 'md', 'txt', 'rtf'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 1 },
    engine: 'Tiptap + mammoth + docx',
    previewRenderer: 'document',
    workflowCompatible: false,
    relatedToolIds: ['create-document', 'word-to-pdf', 'pdf-to-word'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'Original file remains downloadable alongside edited exports so unsupported OOXML elements are never silently lost.',
      hi: 'असमर्थित तत्वों की हानि से बचने के लिए मूल फाइल सुरक्षित रहती है।'
    },
    faqs: [],
    keywords: ['edit docx', 'open word', 'document editor']
  },
  {
    id: 'crown-sheets',
    slug: 'sheets',
    category: 'excel',
    title: { en: 'Crown Sheets — Spreadsheet Workspace', hi: 'Crown Sheets — स्प्रेडशीट कार्यक्षेत्र' },
    shortTitle: { en: 'Crown Sheets', hi: 'Crown Sheets' },
    description: {
      en: 'Create and edit multi-sheet spreadsheets with formulas, sorting, filtering, freeze panes, charts, deduplication, whitespace cleaning, column splitting, and XLSX/CSV/JSON/PDF conversion.',
      hi: 'फ़ॉर्मूले, सॉर्टिंग, फ़िल्टर, चार्ट और XLSX/CSV/JSON/PDF रूपांतरण के साथ स्प्रेडशीट संपादक।'
    },
    instructions: {
      en: 'Create a workbook or import XLSX, CSV, or JSON. Run formulas like =SUM(A1:A5), clean duplicates, plot charts, and export without executing macros.',
      hi: 'नई स्प्रेडशीट बनाएं या XLSX/CSV/JSON आयात करें और निर्यात करें।'
    },
    inputFormats: ['xlsx', 'csv', 'json'],
    outputFormats: ['xlsx', 'csv', 'json', 'pdf'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 5 },
    engine: 'Crown Formula Engine + ExcelJS / openpyxl',
    previewRenderer: 'spreadsheet',
    workflowCompatible: false,
    relatedToolIds: ['pdf-to-excel', 'create-document', 'crown-slides'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'VBA macros and external workbook links are never executed for security.',
      hi: 'सुरक्षा के लिए VBA मैक्रोज़ निष्पादित नहीं किए जाते।'
    },
    faqs: [],
    keywords: ['excel', 'spreadsheet', 'csv to excel', 'excel to csv', 'json to csv', 'csv to json', 'formulas']
  },
  {
    id: 'crown-slides',
    slug: 'slides',
    category: 'powerpoint',
    title: { en: 'Crown Slides — Presentation Studio', hi: 'Crown Slides — प्रेजेंटेशन स्टूडियो' },
    shortTitle: { en: 'Crown Slides', hi: 'Crown Slides' },
    description: {
      en: 'Create and edit slide decks, import PPTX files, arrange slides, add text/shapes/images/backgrounds, preview fullscreen, and export PPTX, PDF, or slide images.',
      hi: 'स्लाइड डेक बनाएं या PPTX आयात करें और PPTX, PDF या इमेज के रूप में निर्यात करें।'
    },
    instructions: {
      en: 'Add slides, customize dimensions and backgrounds, place text, shapes, and images, preview your deck, and export directly to PPTX, PDF, or PNG images.',
      hi: 'स्लाइड जोड़ें, टेक्स्ट और आकार सजाएं और PPTX या PDF में डाउनलोड करें।'
    },
    inputFormats: ['pptx'],
    outputFormats: ['pptx', 'pdf', 'png', 'zip'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 1 },
    engine: 'Crown Slide Studio + PptxGenJS / python-pptx',
    previewRenderer: 'slides',
    workflowCompatible: false,
    relatedToolIds: ['pdf-to-powerpoint', 'create-document', 'crown-sheets'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'Slide transitions and complex PowerPoint SmartArt are simplified during import.',
      hi: 'जटिल एनिमेशन आयात के दौरान सरल किए जा सकते हैं।'
    },
    faqs: [],
    keywords: ['powerpoint', 'pptx', 'deck', 'slides', 'presentation']
  },
  {
    id: 'convert-image',
    slug: 'convert-image',
    category: 'images',
    title: { en: 'Universal Image Converter', hi: 'यूनिवर्सल इमेज कनवर्टर' },
    shortTitle: { en: 'Convert Image', hi: 'इमेज बदलें' },
    description: {
      en: 'Batch convert images across dynamically verified encoders (JPG, PNG, WebP, AVIF, BMP, TIFF, GIF, ICO, SVG, PSD, HEIC) with quality, background fill, EXIF orientation, DPI, and custom naming.',
      hi: 'JPG, PNG, WebP, AVIF, BMP, TIFF, GIF और ICO के बीच बैच रूपांतरण करें।'
    },
    instructions: {
      en: 'Select single or multiple images, choose a verified target format, configure quality or background color for transparent images, and download individually or as a ZIP.',
      hi: 'छवियां चुनें, आउटपुट प्रारूप तय करें और एकल या ZIP में डाउनलोड करें।'
    },
    inputFormats: IMAGE_FORMATS,
    outputFormats: ['jpg', 'png', 'webp', 'avif', 'bmp', 'tiff', 'gif', 'ico', 'zip'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 100, maxPixels: 100000000 },
    engine: 'Browser Canvas/Encoders + Server Pillow (Dynamic Probe)',
    previewRenderer: 'image',
    workflowCompatible: true,
    relatedToolIds: ['png-to-jpg', 'jpg-to-png', 'webp-to-jpg', 'compress-image', 'resize-image'],
    configFields: [
      {
        key: 'targetFormat',
        type: 'select',
        label: { en: 'Target Format', hi: 'लक्ष्य प्रारूप' },
        defaultValue: 'jpg',
        options: [
          { value: 'jpg', label: { en: 'JPEG (.jpg)', hi: 'JPEG (.jpg)' } },
          { value: 'png', label: { en: 'PNG (.png)', hi: 'PNG (.png)' } },
          { value: 'webp', label: { en: 'WebP (.webp)', hi: 'WebP (.webp)' } },
          { value: 'bmp', label: { en: 'BMP (.bmp)', hi: 'BMP (.bmp)' } },
          { value: 'ico', label: { en: 'ICO Icon (.ico)', hi: 'ICO (.ico)' } },
          { value: 'tiff', label: { en: 'TIFF (.tiff — Server)', hi: 'TIFF (सर्वर)' } },
          { value: 'gif', label: { en: 'GIF (.gif — Server)', hi: 'GIF (सर्वर)' } },
          { value: 'avif', label: { en: 'AVIF (.avif — Server)', hi: 'AVIF (सर्वर)' } }
        ]
      },
      {
        key: 'quality',
        type: 'range',
        label: { en: 'Quality', hi: 'गुणवत्ता' },
        defaultValue: 90,
        min: 10,
        max: 100,
        step: 1
      },
      {
        key: 'backgroundColor',
        type: 'color',
        label: { en: 'Background for Transparency', hi: 'पारदर्शिता के लिए पृष्ठभूमि' },
        defaultValue: '#FFFFFF'
      },
      {
        key: 'stripMetadata',
        type: 'boolean',
        label: { en: 'Remove EXIF Metadata', hi: 'EXIF मेटाडेटा हटाएं' },
        defaultValue: true
      },
      {
        key: 'dpi',
        type: 'number',
        label: { en: 'Output DPI Metadata', hi: 'आउटपुट DPI' },
        defaultValue: 300,
        min: 72,
        max: 1200
      },
      {
        key: 'namePattern',
        type: 'text',
        label: { en: 'Filename Pattern', hi: 'फाइल नाम पैटर्न' },
        defaultValue: '{name}',
        placeholder: '{name}_{index}'
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Only formats backed by verified active decoders/encoders are selectable. Transparency and animation loss are explicitly warned before conversion.',
      hi: 'पारदर्शिता या एनिमेशन हटने से पहले स्पष्ट चेतावनी दिखाई जाती है।'
    },
    faqs: [],
    keywords: ['heic', 'avif', 'tiff', 'bmp', 'ico', 'psd', 'batch convert', 'format']
  },
  {
    id: 'png-to-jpg',
    slug: 'png-to-jpg',
    category: 'images',
    title: { en: 'PNG to JPG Converter', hi: 'PNG से JPG कनवर्टर' },
    shortTitle: { en: 'PNG to JPG', hi: 'PNG से JPG' },
    description: {
      en: 'Convert transparent or opaque PNG images into true binary JPEG files locally with selectable background fill and quality control.',
      hi: 'पसंदीदा पृष्ठभूमि रंग और गुणवत्ता के साथ PNG छवियों को वास्तविक JPG में बदलें।'
    },
    instructions: {
      en: 'Drop PNG files, choose background fill color (default white for transparent areas), set JPEG quality, and download immediately.',
      hi: 'PNG फाइलें चुनें, पृष्ठभूमि रंग चुनें और JPG डाउनलोड करें।'
    },
    inputFormats: ['png'],
    outputFormats: ['jpg', 'zip'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 100 },
    engine: 'Browser Canvas JPEG Encoder',
    previewRenderer: 'image',
    workflowCompatible: true,
    relatedToolIds: ['jpg-to-png', 'webp-to-jpg', 'convert-image', 'compress-image'],
    configFields: [
      {
        key: 'quality',
        type: 'range',
        label: { en: 'JPEG Quality', hi: 'JPEG गुणवत्ता' },
        defaultValue: 90,
        min: 10,
        max: 100,
        step: 1
      },
      {
        key: 'backgroundColor',
        type: 'color',
        label: { en: 'Background Color', hi: 'पृष्ठभूमि रंग' },
        defaultValue: '#FFFFFF'
      }
    ],
    status: 'ready',
    limitations: {
      en: 'JPEG does not support alpha transparency; transparent pixels composite onto the chosen background color.',
      hi: 'JPEG पारदर्शिता समर्थित नहीं करता; पारदर्शी भाग चुने गए रंग से भरे जाते हैं।'
    },
    faqs: [],
    keywords: ['png', 'jpg', 'jpeg', 'white background']
  },
  {
    id: 'jpg-to-png',
    slug: 'jpg-to-png',
    category: 'images',
    title: { en: 'JPG to PNG Converter', hi: 'JPG से PNG कनवर्टर' },
    shortTitle: { en: 'JPG to PNG', hi: 'JPG से PNG' },
    description: {
      en: 'Convert JPEG/JPG/JFIF photos into lossless PNG files locally in your browser with batch ZIP download.',
      hi: 'JPEG छवियों को लॉसलेस PNG में अपने डिवाइस पर बदलें।'
    },
    instructions: {
      en: 'Select JPEG images and convert them directly to binary PNG format on your device.',
      hi: 'JPEG छवियां चुनें और सीधे PNG में बदलें।'
    },
    inputFormats: ['jpg', 'jpeg', 'jfif'],
    outputFormats: ['png', 'zip'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 100 },
    engine: 'Browser Canvas PNG Encoder',
    previewRenderer: 'image',
    workflowCompatible: true,
    relatedToolIds: ['png-to-jpg', 'convert-image', 'remove-background'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'Lossless PNG files are typically larger than compressed JPEGs.',
      hi: 'PNG फाइलें सामान्यतः JPEG से बड़ी होती हैं।'
    },
    faqs: [],
    keywords: ['jpeg', 'png', 'lossless']
  },
  {
    id: 'webp-to-jpg',
    slug: 'webp-to-jpg',
    category: 'images',
    title: { en: 'WebP to JPG Converter', hi: 'WebP से JPG कनवर्टर' },
    shortTitle: { en: 'WebP to JPG', hi: 'WebP से JPG' },
    description: {
      en: 'Convert modern WebP images to universally compatible JPEG files locally with quality and background fill controls.',
      hi: 'WebP छवियों को उच्च गुणवत्ता वाले JPG में अपने डिवाइस पर बदलें।'
    },
    instructions: {
      en: 'Drop WebP images, configure background color and quality, and download crisp JPG files.',
      hi: 'WebP फाइलें चुनें और JPG डाउनलोड करें।'
    },
    inputFormats: ['webp'],
    outputFormats: ['jpg', 'zip'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 100 },
    engine: 'Browser Canvas JPEG Encoder',
    previewRenderer: 'image',
    workflowCompatible: true,
    relatedToolIds: ['convert-image', 'png-to-jpg', 'compress-image'],
    configFields: [
      {
        key: 'quality',
        type: 'range',
        label: { en: 'JPEG Quality', hi: 'JPEG गुणवत्ता' },
        defaultValue: 90,
        min: 10,
        max: 100,
        step: 1
      },
      {
        key: 'backgroundColor',
        type: 'color',
        label: { en: 'Background Color', hi: 'पृष्ठभूमि रंग' },
        defaultValue: '#FFFFFF'
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Animated WebP images export the first frame when converted to JPEG.',
      hi: 'एनिमेटेड WebP का पहला फ्रेम JPG में सहेजा जाता है।'
    },
    faqs: [],
    keywords: ['webp', 'jpg', 'jpeg']
  },
  {
    id: 'resize-image',
    slug: 'resize-image',
    category: 'images',
    title: { en: 'Advanced Image Resizer', hi: 'एडवांस्ड इमेज रिसाइज़र' },
    shortTitle: { en: 'Resize Image', hi: 'इमेज रिसाइज़' },
    description: {
      en: 'Resize by px, %, cm, mm, inches, DPI, megapixels, or max file size with aspect presets, interactive crop handles, focal point, padding, and smart fit strategies.',
      hi: 'px, %, cm, mm, इंच, DPI, मेगापिक्सेल या अधिकतम आकार से इमेज रिसाइज़ करें।'
    },
    instructions: {
      en: 'Select an image, pick pixel or physical units, lock aspect ratio or choose a preset (1:1, 16:9, 4K, Passport/Form), choose contain/cover/pad strategy, and export.',
      hi: 'इमेज चुनें, आकार और इकाई तय करें और बिना विकृति के रिसाइज़ करें।'
    },
    inputFormats: BROWSER_IMAGE_INPUTS,
    outputFormats: ['jpg', 'png', 'webp', 'bmp'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 100, maxPixels: 100000000 },
    engine: 'Browser High-Quality Resampler / Pillow Lanczos',
    previewRenderer: 'image',
    workflowCompatible: true,
    relatedToolIds: ['crop-image', 'compress-image', 'application-kit', 'edit-image'],
    configFields: [
      {
        key: 'width',
        type: 'number',
        label: { en: 'Width (px)', hi: 'चौड़ाई (px)' },
        defaultValue: 1200,
        min: 1,
        max: 16000
      },
      {
        key: 'height',
        type: 'number',
        label: { en: 'Height (px)', hi: 'ऊंचाई (px)' },
        defaultValue: 800,
        min: 1,
        max: 16000
      },
      {
        key: 'fit',
        type: 'select',
        label: { en: 'Resize Strategy', hi: 'रिसाइज़ रणनीति' },
        defaultValue: 'contain',
        options: [
          { value: 'contain', label: { en: 'Contain (Preserve Aspect)', hi: 'कंटेन (अनुपात सुरक्षित)' } },
          { value: 'cover', label: { en: 'Cover (Crop to Fill)', hi: 'कवर (भरने के लिए क्रॉप)' } },
          { value: 'pad', label: { en: 'Pad to Exact Dimensions', hi: 'सटीक आकार के लिए पैडिंग' } },
          { value: 'stretch', label: { en: 'Stretch (Explicit)', hi: 'स्ट्रेच' } }
        ]
      },
      {
        key: 'preventEnlargement',
        type: 'boolean',
        label: { en: 'Prevent Enlargement', hi: 'बड़ा होने से रोकें' },
        defaultValue: false
      },
      {
        key: 'outputFormat',
        type: 'select',
        label: { en: 'Output Format', hi: 'आउटपुट प्रारूप' },
        defaultValue: 'jpg',
        options: [
          { value: 'jpg', label: { en: 'JPEG', hi: 'JPEG' } },
          { value: 'png', label: { en: 'PNG', hi: 'PNG' } },
          { value: 'webp', label: { en: 'WebP', hi: 'WebP' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Physical print units (cm, mm, inches) calculate exact pixel counts using your selected DPI.',
      hi: 'cm, mm और इंच के लिए चुने गए DPI के अनुसार पिक्सेल गणना होती है।'
    },
    faqs: [],
    keywords: ['dimensions', 'pixels', 'cm', 'mm', 'dpi', 'scale', 'aspect ratio', 'passport photo']
  },
  {
    id: 'crop-image',
    slug: 'crop-image',
    category: 'images',
    title: { en: 'Interactive Image Cropper', hi: 'इंटरैक्टिव इमेज क्रॉपर' },
    shortTitle: { en: 'Crop Image', hi: 'इमेज क्रॉप' },
    description: {
      en: 'Crop images precisely with draggable handles, aspect ratio presets, pixel coordinates, zoom, and focal alignment.',
      hi: 'सटीक पिक्सेल निर्देशांक और अनुपात प्रीसेट के साथ इमेज क्रॉप करें।'
    },
    instructions: {
      en: 'Upload an image, drag the interactive crop frame or pick an aspect preset (1:1, 4:3, 16:9, 3:4, Freeform), and export the cropped image.',
      hi: 'इमेज अपलोड करें, क्रॉप क्षेत्र चुनें और डाउनलोड करें।'
    },
    inputFormats: BROWSER_IMAGE_INPUTS,
    outputFormats: ['jpg', 'png', 'webp'],
    browserCapable: true,
    serverCapable: false,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 1 },
    engine: 'Browser Canvas Cropper',
    previewRenderer: 'image',
    workflowCompatible: true,
    relatedToolIds: ['resize-image', 'edit-image', 'application-kit'],
    configFields: [
      {
        key: 'aspect',
        type: 'select',
        label: { en: 'Aspect Ratio', hi: 'पहलू अनुपात' },
        defaultValue: 'free',
        options: [
          { value: 'free', label: { en: 'Freeform', hi: 'फ्रीफॉर्म' } },
          { value: '1:1', label: { en: '1:1 Square', hi: '1:1 वर्ग' } },
          { value: '3:4', label: { en: '3:4 Portrait', hi: '3:4 पोर्ट्रेट' } },
          { value: '4:3', label: { en: '4:3 Standard', hi: '4:3 मानक' } },
          { value: '16:9', label: { en: '16:9 Widescreen', hi: '16:9 वाइडस्क्रीन' } },
          { value: '9:16', label: { en: '9:16 Vertical', hi: '9:16 वर्टिकल' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Processes completely locally on your device.',
      hi: 'यह पूरी तरह आपके डिवाइस पर चलता है।'
    },
    faqs: [],
    keywords: ['cut', 'trim', 'frame', 'aspect']
  },
  {
    id: 'compress-image',
    slug: 'compress-image',
    category: 'compression',
    title: { en: 'Intelligent Target Size Image Compressor', hi: 'इंटेलिजेंट टारगेट साइज़ इमेज कंप्रेसर' },
    shortTitle: { en: 'Compress Image', hi: 'इमेज कंप्रेस' },
    description: {
      en: 'Compress photos to exact KB/MB targets (10 KB to 10 MB or custom min-max range) using adaptive bounded search, live before/after comparison slider, and honest constraint diagnostics.',
      hi: '10 KB से 10 MB या कस्टम रेंज तक सटीक आकार में इमेज कंप्रेस करें और पहले/बाद तुलना देखें।'
    },
    instructions: {
      en: 'Pick a target size preset (such as 50 KB or 200 KB) or custom range, decide whether dimension downscaling is allowed, and inspect actual byte savings.',
      hi: 'लक्ष्य आकार चुनें जैसे 50 KB, विकल्प सेट करें और वास्तविक बचत देखें।'
    },
    inputFormats: BROWSER_IMAGE_INPUTS,
    outputFormats: ['jpg', 'webp', 'png'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 100 },
    engine: 'Adaptive Binary Search Encoder (Browser + Pillow)',
    previewRenderer: 'comparison',
    workflowCompatible: true,
    relatedToolIds: ['resize-image', 'application-kit', 'compress-pdf', 'convert-image'],
    configFields: [
      {
        key: 'targetSizeKb',
        type: 'number',
        label: { en: 'Target Max Size (KB)', hi: 'लक्ष्य अधिकतम आकार (KB)' },
        defaultValue: 50,
        min: 5,
        max: 20480
      },
      {
        key: 'minSizeKb',
        type: 'number',
        label: { en: 'Optional Min Size (KB)', hi: 'न्यूनतम आकार (KB)' },
        defaultValue: 0,
        min: 0,
        max: 20480
      },
      {
        key: 'format',
        type: 'select',
        label: { en: 'Output Format', hi: 'आउटपुट प्रारूप' },
        defaultValue: 'jpg',
        options: [
          { value: 'jpg', label: { en: 'JPEG (.jpg)', hi: 'JPEG (.jpg)' } },
          { value: 'webp', label: { en: 'WebP (.webp)', hi: 'WebP (.webp)' } },
          { value: 'png', label: { en: 'PNG (.png)', hi: 'PNG (.png)' } }
        ]
      },
      {
        key: 'allowResize',
        type: 'boolean',
        label: { en: 'Allow Dimension Downscaling If Needed', hi: 'आवश्यक होने पर आकार कम करने की अनुमति दें' },
        defaultValue: true
      }
    ],
    status: 'ready',
    limitations: {
      en: 'If a lossless PNG or locked large resolution cannot fit inside the target KB, CrownPrism reports the exact constraint to relax rather than faking results.',
      hi: 'असंभव सीमा होने पर सटीक कारण बताया जाता है; कभी नकली परिणाम नहीं दिखाया जाता।'
    },
    faqs: [],
    keywords: ['50kb', '20kb', '100kb', '200kb', 'reduce size', 'optimize', 'shrink photo']
  },
  {
    id: 'edit-image',
    slug: 'edit-image',
    category: 'images',
    title: { en: 'Professional Image Editor', hi: 'प्रोफेशनल इमेज संपादक' },
    shortTitle: { en: 'Image Editor', hi: 'इमेज एडिट' },
    description: {
      en: 'Non-destructive layered image workspace with tone adjustments, filters, rotate/flip/straighten, text/watermarks, drawing, shapes, borders, collage, palette picker, Base64, and Favicon/App Icon generator.',
      hi: 'लेयर, कलर एडजस्टमेंट, टेक्स्ट, वॉटरमार्क, कोलाज, कलर पैलेट, Base64 और फेविकॉन जनरेटर वाला इमेज एडिटर।'
    },
    instructions: {
      en: 'Load an image to adjust exposure, contrast, temperature, sharpness, blur, pixelation, add layers, build collages, extract color palettes, or generate favicon bundles.',
      hi: 'इमेज खोलें, एडजस्टमेंट और लेयर्स लगाएं और पहले/बाद तुलना के साथ निर्यात करें।'
    },
    inputFormats: BROWSER_IMAGE_INPUTS,
    outputFormats: ['png', 'jpg', 'webp', 'ico', 'zip'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 10 },
    engine: 'Non-Destructive Layered Canvas Studio + OpenCV',
    previewRenderer: 'image',
    workflowCompatible: false,
    relatedToolIds: ['remove-background', 'resize-image', 'upscale-image', 'face-blur'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'Very large canvases (>8000px) may be constrained by browser GPU canvas memory limits.',
      hi: 'अत्यधिक बड़ी छवियां ब्राउज़र मेमोरी सीमा के अधीन होती हैं।'
    },
    faqs: [],
    keywords: ['filters', 'layers', 'watermark', 'collage', 'favicon', 'base64', 'palette', 'color picker', 'blur', 'pixelate']
  },
  {
    id: 'remove-background',
    slug: 'remove-background',
    category: 'images',
    title: { en: 'Background Remover & Replacer', hi: 'बैकग्राउंड रिमूवर और रिप्लेसर' },
    shortTitle: { en: 'Remove BG', hi: 'बैकग्राउंड हटाएं' },
    description: {
      en: 'Remove image backgrounds into crisp transparent PNGs or replace with solid studio colors (white, light blue, custom hex) using GrabCut foreground segmentation and local edge matting.',
      hi: 'इमेज का बैकग्राउंड हटाएं और पारदर्शी PNG या सफेद/कस्टम रंग के साथ सहेजें।'
    },
    instructions: {
      en: 'Upload a portrait, signature, or product photo. Choose transparent output or a solid replacement color and inspect the interactive before/after slider.',
      hi: 'फोटो या हस्ताक्षर अपलोड करें और पारदर्शी या ठोस पृष्ठभूमि चुनें।'
    },
    inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
    outputFormats: ['png', 'jpg', 'webp'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 30 * MB, maxFiles: 20 },
    engine: 'OpenCV GrabCut + Soft Alpha Matting (Server) / Local Edge-Flood (Browser)',
    previewRenderer: 'comparison',
    workflowCompatible: true,
    relatedToolIds: ['application-kit', 'edit-image', 'resize-image', 'compress-image'],
    configFields: [
      {
        key: 'mode',
        type: 'select',
        label: { en: 'Segmentation Mode', hi: 'सेगमेंटेशन मोड' },
        defaultValue: 'auto_subject',
        options: [
          { value: 'auto_subject', label: { en: 'Auto Subject (Portrait / Object)', hi: 'ऑटो सब्जेक्ट (पोर्ट्रेट/वस्तु)' } },
          { value: 'signature', label: { en: 'Signature / Document Paper Cleanup', hi: 'हस्ताक्षर / कागज़ सफाई' } },
          { value: 'backdrop', label: { en: 'Uniform Studio Backdrop Removal', hi: 'समान बैकड्रॉप हटाना' } }
        ]
      },
      {
        key: 'replacementBg',
        type: 'select',
        label: { en: 'New Background', hi: 'नया बैकग्राउंड' },
        defaultValue: 'transparent',
        options: [
          { value: 'transparent', label: { en: 'Transparent (PNG)', hi: 'पारदर्शी (PNG)' } },
          { value: '#FFFFFF', label: { en: 'Pure White (#FFFFFF)', hi: 'सफेद (#FFFFFF)' } },
          { value: '#E0F2FE', label: { en: 'Passport Light Blue', hi: 'हल्का नीला' } },
          { value: 'custom', label: { en: 'Custom Color', hi: 'कस्टम रंग' } }
        ]
      },
      {
        key: 'customColor',
        type: 'color',
        label: { en: 'Custom Background Color', hi: 'कस्टम रंग' },
        defaultValue: '#FFFFFF'
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Subjects with strong contrast against the background produce the sharpest alpha edges; signature mode isolates dark ink cleanly from paper.',
      hi: 'स्पष्ट कंट्रास्ट वाली छवियों पर सर्वश्रेष्ठ परिणाम मिलते हैं।'
    },
    faqs: [],
    keywords: ['transparent', 'cutout', 'bg remove', 'signature transparent', 'passport background']
  },
  {
    id: 'upscale-image',
    slug: 'upscale-image',
    category: 'images',
    title: { en: 'Image Upscaler & Restoration', hi: 'इमेज अपस्केलर और रेस्टोरेशन' },
    shortTitle: { en: 'Upscale & Restore', hi: 'इमेज अपस्केल' },
    description: {
      en: 'Enlarge images 2× or 4× with detail-preserving Lanczos resampling, adaptive unsharp masking, non-local means denoising, and CLAHE contrast restoration.',
      hi: 'लैंक्ज़ोस अपस्केलिंग, नॉइज़ रिडक्शन और कंट्रास्ट सुधार के साथ इमेज को 2× या 4× बढ़ाएं।'
    },
    instructions: {
      en: 'Upload an image, choose 2× or 4× scale and optional noise reduction or clarity enhancement, and compare before and after.',
      hi: 'इमेज अपलोड करें, स्केल चुनें और सुधार देखें।'
    },
    inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
    outputFormats: ['png', 'jpg', 'webp'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 25 * MB, maxFiles: 5, maxPixels: 25000000 },
    engine: 'OpenCV Lanczos + Non-Local Means Denoising + CLAHE',
    previewRenderer: 'comparison',
    workflowCompatible: true,
    relatedToolIds: ['edit-image', 'resize-image', 'compress-image'],
    configFields: [
      {
        key: 'scale',
        type: 'select',
        label: { en: 'Upscale Factor', hi: 'स्केल गुणक' },
        defaultValue: '2',
        options: [
          { value: '2', label: { en: '2× Resolution', hi: '2× रिज़ॉल्यूशन' } },
          { value: '3', label: { en: '3× Resolution', hi: '3× रिज़ॉल्यूशन' } },
          { value: '4', label: { en: '4× Resolution', hi: '4× रिज़ॉल्यूशन' } }
        ]
      },
      {
        key: 'denoise',
        type: 'boolean',
        label: { en: 'Apply Noise Reduction', hi: 'नॉइज़ रिडक्शन लागू करें' },
        defaultValue: true
      },
      {
        key: 'restoreContrast',
        type: 'boolean',
        label: { en: 'Enhance Clarity & Contrast (CLAHE)', hi: 'स्पष्टता और कंट्रास्ट सुधारें' },
        defaultValue: true
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Maximum output pixel count is bounded to protect memory stability; mathematical super-resolution sharpens real details without inventing fake faces.',
      hi: 'मेमोरी सुरक्षा के लिए अधिकतम पिक्सेल सीमा लागू है।'
    },
    faqs: [],
    keywords: ['enhance', 'denoise', 'sharpen', 'restore', 'super resolution', '2x', '4x']
  },
  {
    id: 'face-blur',
    slug: 'face-blur',
    category: 'privacy',
    title: { en: 'Face Blur & Privacy Masking', hi: 'चेहरा ब्लर और गोपनीयता मास्क' },
    shortTitle: { en: 'Face Blur', hi: 'फेस ब्लर' },
    description: {
      en: 'Automatically detect frontal faces with OpenCV and apply Gaussian blur or pixelation, plus manual privacy masking for license plates or IDs.',
      hi: 'चेहरों को स्वचालित रूप से पहचानें और ब्लर या पिक्सेलेट करें।'
    },
    instructions: {
      en: 'Upload an image, choose Gaussian blur or pixelation strength, and download the anonymized image.',
      hi: 'इमेज अपलोड करें और ब्लर या पिक्सेल प्रभाव चुनें।'
    },
    inputFormats: ['jpg', 'jpeg', 'png', 'webp'],
    outputFormats: ['png', 'jpg', 'webp'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 30 * MB, maxFiles: 10 },
    engine: 'OpenCV Haar Cascade + Gaussian/Pixelation Mask',
    previewRenderer: 'comparison',
    workflowCompatible: true,
    relatedToolIds: ['edit-image', 'pdf-metadata', 'redact-pdf'],
    configFields: [
      {
        key: 'style',
        type: 'select',
        label: { en: 'Mask Style', hi: 'मास्क शैली' },
        defaultValue: 'pixelate',
        options: [
          { value: 'pixelate', label: { en: 'Mosaic Pixelation', hi: 'पिक्सेलेशन' } },
          { value: 'blur', label: { en: 'Strong Gaussian Blur', hi: 'गॉसियन ब्लर' } }
        ]
      },
      {
        key: 'strength',
        type: 'range',
        label: { en: 'Intensity', hi: 'तीव्रता' },
        defaultValue: 25,
        min: 10,
        max: 60,
        step: 5
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Automated cascade detection works best on frontal faces; verify output and use Image Editor manual masking for angled profiles.',
      hi: 'साइड एंगल चेहरों के लिए मैनुअल मास्क की जांच करें।'
    },
    faqs: [],
    keywords: ['anonymize', 'censor', 'pixelate face', 'privacy']
  },
  {
    id: 'gif-studio',
    slug: 'gif-studio',
    category: 'images',
    title: { en: 'GIF Creator, Extractor & Optimizer', hi: 'GIF क्रिएटर और फ्रेम एक्सट्रैक्टर' },
    shortTitle: { en: 'GIF Studio', hi: 'GIF स्टूडियो' },
    description: {
      en: 'Build animated GIFs from multiple images with custom frame delay, extract every frame of an animated GIF as PNGs, or optimize GIF palette size.',
      hi: 'कई छवियों से एनिमेटेड GIF बनाएं, फ्रेम निकालें या GIF का आकार घटाएं।'
    },
    instructions: {
      en: 'Upload multiple images to create a looping GIF, or upload an existing GIF to extract frames or optimize its file size.',
      hi: 'GIF बनाने के लिए कई छवियां चुनें या फ्रेम निकालने के लिए GIF अपलोड करें।'
    },
    inputFormats: ['gif', 'png', 'jpg', 'jpeg', 'webp'],
    outputFormats: ['gif', 'zip'],
    browserCapable: false,
    serverCapable: true,
    defaultLocation: 'server',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 60 },
    engine: 'Pillow Animated GIF Engine',
    previewRenderer: 'image',
    workflowCompatible: false,
    relatedToolIds: ['convert-image', 'compress-image', 'edit-image'],
    configFields: [
      {
        key: 'mode',
        type: 'select',
        label: { en: 'Operation', hi: 'कार्य' },
        defaultValue: 'create',
        options: [
          { value: 'create', label: { en: 'Create Animated GIF from Images', hi: 'छवियों से GIF बनाएं' } },
          { value: 'extract', label: { en: 'Extract All GIF Frames (PNG ZIP)', hi: 'सभी फ्रेम निकालें (ZIP)' } },
          { value: 'optimize', label: { en: 'Optimize Animated GIF Size', hi: 'GIF आकार घटाएं' } }
        ]
      },
      {
        key: 'durationMs',
        type: 'number',
        label: { en: 'Frame Delay (ms)', hi: 'फ्रेम अंतराल (ms)' },
        defaultValue: 250,
        min: 40,
        max: 5000
      },
      {
        key: 'colors',
        type: 'number',
        label: { en: 'Palette Colors (Optimize)', hi: 'रंग संख्या' },
        defaultValue: 128,
        min: 16,
        max: 256
      }
    ],
    status: 'ready',
    limitations: {
      en: 'GIF format supports up to 256 indexed colors per frame.',
      hi: 'GIF प्रारूप प्रति फ्रेम अधिकतम 256 रंगों का समर्थन करता है।'
    },
    faqs: [],
    keywords: ['animated gif', 'frames', 'gif maker', 'optimize gif']
  },
  {
    id: 'ocr',
    slug: 'ocr',
    category: 'pdf',
    title: { en: 'Crown OCR — Multilingual Text Recognition', hi: 'Crown OCR — बहुभाषी टेक्स्ट पहचान' },
    shortTitle: { en: 'OCR Text', hi: 'OCR टेक्स्ट' },
    description: {
      en: 'Extract editable text, Word documents, Excel tables, and searchable PDFs from scanned images and PDFs across English, Hindi, Marathi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, and Punjabi.',
      hi: 'अंग्रेजी, हिंदी, मराठी, गुजराती, बंगाली, तमिल, तेलुगु, कन्नड़, मलयालम और पंजाबी में स्कैन किए गए दस्तावेज़ों से टेक्स्ट निकालें।'
    },
    instructions: {
      en: 'Upload an image or scanned PDF, pick one or more languages, review confidence scores and edit recognized text before exporting to TXT, DOCX, or Searchable PDF.',
      hi: 'स्कैन की गई इमेज या PDF अपलोड करें, भाषा चुनें, टेक्स्ट सुधारें और डाउनलोड करें।'
    },
    inputFormats: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'bmp', 'tiff'],
    outputFormats: ['txt', 'docx', 'pdf', 'xlsx'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 10, maxPages: 50 },
    engine: 'Tesseract.js WASM (10 Indian + English packs) / Server OCR',
    previewRenderer: 'text',
    workflowCompatible: true,
    relatedToolIds: ['scan-document', 'pdf-to-word', 'pdf-to-text'],
    configFields: [
      {
        key: 'language',
        type: 'select',
        label: { en: 'OCR Language', hi: 'OCR भाषा' },
        defaultValue: 'eng',
        options: [
          { value: 'eng', label: { en: 'English', hi: 'अंग्रेज़ी (English)' } },
          { value: 'hin', label: { en: 'Hindi (हिन्दी)', hi: 'हिन्दी (Hindi)' } },
          { value: 'eng+hin', label: { en: 'English + Hindi', hi: 'अंग्रेज़ी + हिन्दी' } },
          { value: 'mar', label: { en: 'Marathi (मराठी)', hi: 'मराठी' } },
          { value: 'guj', label: { en: 'Gujarati (ગુજરાતી)', hi: 'गुजराती' } },
          { value: 'ben', label: { en: 'Bengali (বাংলা)', hi: 'बंगाली' } },
          { value: 'tam', label: { en: 'Tamil (தமிழ்)', hi: 'तमिल' } },
          { value: 'tel', label: { en: 'Telugu (తెలుగు)', hi: 'तेलुगु' } },
          { value: 'kan', label: { en: 'Kannada (ಕನ್ನಡ)', hi: 'कन्नड़' } },
          { value: 'mal', label: { en: 'Malayalam (മലയാളം)', hi: 'मलयालम' } },
          { value: 'pan', label: { en: 'Punjabi (ਪੰਜਾਬੀ)', hi: 'पंजाबी' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Browser OCR fetches language traineddata the first time a language is selected, then caches it locally in browser storage.',
      hi: 'पहली बार भाषा चुनने पर उसका भाषा डेटा ब्राउज़र में कैश होता है।'
    },
    faqs: [],
    keywords: ['hindi ocr', 'scan to text', 'searchable pdf', 'image to text', 'indian languages']
  },
  {
    id: 'scan-document',
    slug: 'scan-document',
    category: 'images',
    title: { en: 'Crown Scan — Document Scanner', hi: 'Crown Scan — दस्तावेज़ स्कैनर' },
    shortTitle: { en: 'Crown Scan', hi: 'Crown Scan' },
    description: {
      en: 'Capture multi-page documents from camera or photos with automatic boundary detection, 4-point perspective warp, shadow reduction, deskew, B&W/Color/Receipt/ID Card layouts, and PDF export.',
      hi: 'कैमरा या फोटो से किनारा पहचान, पर्सपेक्टिव सुधार, छाया हटाने और ID कार्ड लेआउट के साथ PDF स्कैन बनाएं।'
    },
    instructions: {
      en: 'Capture from your webcam/mobile camera or upload document photos, adjust corner handles if needed, pick scan filter (B&W, Grayscale, Color, Receipt, ID Card), and export a crisp multi-page PDF.',
      hi: 'कैमरा या फोटो से पेज जोड़ें, स्कैन फ़िल्टर चुनें और PDF डाउनलोड करें।'
    },
    inputFormats: ['jpg', 'jpeg', 'png', 'webp'],
    outputFormats: ['pdf', 'jpg', 'png'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 40 },
    engine: 'WebRTC + OpenCV Perspective & Shadow Engine',
    previewRenderer: 'image',
    workflowCompatible: true,
    relatedToolIds: ['ocr', 'jpg-to-pdf', 'compress-pdf', 'application-kit'],
    configFields: [
      {
        key: 'scanMode',
        type: 'select',
        label: { en: 'Scan Filter', hi: 'स्कैन फ़िल्टर' },
        defaultValue: 'bw',
        options: [
          { value: 'bw', label: { en: 'Crisp Black & White Document', hi: 'ब्लैक एंड व्हाइट दस्तावेज़' } },
          { value: 'grayscale', label: { en: 'Clean Grayscale', hi: 'ग्रेस्केल' } },
          { value: 'color', label: { en: 'Shadow-Reduced Color', hi: 'रंगीन (छाया रहित)' } },
          { value: 'receipt', label: { en: 'High-Contrast Receipt', hi: 'रसीद मोड' } },
          { value: 'id_card', label: { en: 'ID Card Front + Back on Single Page', hi: 'ID कार्ड फ्रंट+बैक' } }
        ]
      }
    ],
    status: 'ready',
    limitations: {
      en: 'Automatic edge detection performs best when the paper contrasts against the table surface; manual 4-corner handles let you refine any angle.',
      hi: 'स्वचालित किनारा पहचान के लिए कागज़ और पृष्ठभूमि के बीच कंट्रास्ट सहायक होता है।'
    },
    faqs: [],
    keywords: ['camera', 'scanner', 'perspective', 'deskew', 'id card', 'receipt', 'shadow']
  },
  {
    id: 'application-kit',
    slug: 'application-kit',
    category: 'privacy',
    title: { en: 'Application Kit — Exam & Form Compliance Mode', hi: 'एप्लिकेशन किट — फॉर्म और परीक्षा मोड' },
    shortTitle: { en: 'Application Kit', hi: 'एप्लिकेशन किट' },
    description: {
      en: 'Flagship workspace for government, university, and job portals: prepare compliant photographs, clean signatures, and merged compressed PDFs with independent binary verification and one-click ZIP export.',
      hi: 'परीक्षा, विश्वविद्यालय और नौकरी के फॉर्म के लिए फोटो, हस्ताक्षर और PDF को सटीक नियमों के अनुसार तैयार और सत्यापित करें।'
    },
    instructions: {
      en: 'Select an editable template or enter the exact dimensions, format, and min/max KB limits printed on your official form. Every output is independently verified before export.',
      hi: 'अपना फॉर्म टेम्पलेट चुनें या सटीक आयाम और KB सीमा दर्ज करें। हर फाइल की स्वतंत्र जांच की जाती है।'
    },
    inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
    outputFormats: ['jpg', 'png', 'pdf', 'zip'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 50 * MB, maxFiles: 25 },
    engine: 'CrownPrism Verified Kit Engine + Binary Post-Check Validator',
    previewRenderer: 'kit',
    workflowCompatible: false,
    relatedToolIds: ['resize-image', 'compress-image', 'remove-background', 'merge-pdf'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'Built-in presets are editable user-configurable templates; always cross-check dimensions and byte limits against your current official notification.',
      hi: 'सभी प्रीसेट संपादन योग्य हैं; कृपया अपनी आधिकारिक सूचना के अनुसार मान जांच लें।'
    },
    faqs: [],
    keywords: ['ssc', 'upsc', 'railway', 'banking', 'ibps', 'passport photo', 'signature', 'govt form', 'admission']
  },
  {
    id: 'workflows',
    slug: 'workflows',
    category: 'pdf',
    title: { en: 'Crown Flow — Visual Workflow Automation', hi: 'Crown Flow — विजुअल वर्कफ़्लो इंजन' },
    shortTitle: { en: 'Crown Flow', hi: 'Crown Flow' },
    description: {
      en: 'Chain multiple compatible tools into repeatable zero-reupload pipelines with type checking, intermediate previews, batch execution, failure retry, and validated JSON import/export.',
      hi: 'बिना बार-बार डाउनलोड/अपलोड किए कई टूल को एक स्वचालित पाइपलाइन में जोड़ें।'
    },
    instructions: {
      en: 'Start from a preset template or stack compatible steps, configure each stage, drop single or batch files, preview intermediate results, and save or export your workflow JSON.',
      hi: 'टेम्पलेट चुनें या चरण जोड़ें, फाइलें डालें और पूरा वर्कफ़्लो एक साथ चलाएं।'
    },
    inputFormats: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'bmp', 'docx', 'xlsx', 'pptx', 'txt', 'md', 'html'],
    outputFormats: ['pdf', 'jpg', 'png', 'webp', 'zip'],
    browserCapable: true,
    serverCapable: true,
    defaultLocation: 'browser',
    limits: { maxFileSizeBytes: 100 * MB, maxFiles: 100 },
    engine: '@crownprism/workflow-engine',
    previewRenderer: 'workflow',
    workflowCompatible: false,
    relatedToolIds: ['application-kit', 'compress-image', 'merge-pdf', 'ocr'],
    configFields: [],
    status: 'ready',
    limitations: {
      en: 'Workflow JSON exports never include files, passwords, or credentials. Local-Only mode blocks workflows containing server-only steps.',
      hi: 'वर्कफ़्लो JSON में कभी फाइलें या पासवर्ड सहेजे नहीं जाते।'
    },
    faqs: [],
    keywords: ['automation', 'pipeline', 'batch', 'chain', 'macro', 'flow']
  }
];

export const TOOL_CATEGORIES: { id: ToolCategory; label: { en: string; hi: string }; color: string }[] = [
  { id: 'pdf', label: { en: 'PDF', hi: 'PDF' }, color: '#EF4444' },
  { id: 'word', label: { en: 'Word & Docs', hi: 'Word और दस्तावेज़' }, color: '#2563EB' },
  { id: 'excel', label: { en: 'Excel & Sheets', hi: 'Excel और शीट्स' }, color: '#16A34A' },
  { id: 'powerpoint', label: { en: 'PowerPoint & Slides', hi: 'PowerPoint और स्लाइड्स' }, color: '#F97316' },
  { id: 'images', label: { en: 'Images', hi: 'इमेज' }, color: '#8B5CF6' },
  { id: 'privacy', label: { en: 'Privacy & Security', hi: 'गोपनीयता और सुरक्षा' }, color: '#0D9488' },
  { id: 'compression', label: { en: 'Compression', hi: 'कंप्रेशन' }, color: '#DB2777' }
];
