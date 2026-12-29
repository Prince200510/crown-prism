import type { Locale, ToolCategory } from '@crownprism/shared-types';

export const CROWN_COLORS = {
  primary: '#7C3AED',
  primaryHover: '#6D28D9',
  accentViolet: '#A78BFA',
  lavender: '#C4B5FD',
  deepPurple: '#4C1D95',
  darkBg: '#0C0A14',
  darkElevated: '#171321',
  darkCard: '#201A30',
  lightBg: '#F8F9FD',
  lightSurface: '#FFFFFF',
  lightText: '#171526',
  darkText: '#F5F3FF',
  secondaryText: '#8E8A9F',
  success: '#10B981',
  warning: '#F59E0B',
  error: '#EF4444',
  info: '#3B82F6'
} as const;

export const CATEGORY_COLORS: Record<ToolCategory, string> = {
  pdf: '#EF4444',
  word: '#2563EB',
  excel: '#16A34A',
  powerpoint: '#F97316',
  images: '#8B5CF6',
  privacy: '#0D9488',
  compression: '#DB2777'
};

export interface Dictionary {
  brandTagline: string;
  heroTitle: string;
  heroSubtitle: string;
  navAllTools: string;
  navPdf: string;
  navDocuments: string;
  navImages: string;
  navCompress: string;
  navWorkflows: string;
  navApplicationKit: string;
  searchPlaceholder: string;
  dropzoneTitle: string;
  dropzoneSubtitle: string;
  dropzoneBrowseFiles: string;
  dropzoneBrowseFolder: string;
  dropzonePasteClipboard: string;
  dropzoneCamera: string;
  localOnlyMode: string;
  localOnlyEnabled: string;
  localOnlyDisabled: string;
  localOnlyBlockedMsg: string;
  processedOnDevice: string;
  serverProcessingRequired: string;
  recentTools: string;
  favoriteTools: string;
  recommendedActions: string;
  toolDirectory: string;
  commandPaletteHint: string;
  themeLight: string;
  themeDark: string;
  themeSystem: string;
  processButton: string;
  cancelButton: string;
  retryButton: string;
  resetButton: string;
  downloadButton: string;
  deleteTempButton: string;
  addMoreFiles: string;
  continueWithTool: string;
  originalSize: string;
  outputSize: string;
  savedLabel: string;
  noFilesSelected: string;
  privacyGuarantee: string;
  clearWorkspace: string;
}

export const TRANSLATIONS: Record<Locale, Dictionary> = {
  en: {
    brandTagline: 'Your files. Your rules.',
    heroTitle: 'Your files. Your rules.',
    heroSubtitle: 'Convert, edit, compress and create files in one workspace.',
    navAllTools: 'All Tools',
    navPdf: 'PDF',
    navDocuments: 'Documents',
    navImages: 'Images',
    navCompress: 'Compress',
    navWorkflows: 'Workflows',
    navApplicationKit: 'Application Kit',
    searchPlaceholder: 'Search tools, formats, or actions…',
    dropzoneTitle: 'Drop files, folders, or paste from clipboard',
    dropzoneSubtitle: 'Real binary signature detection — never trusts file extensions blindly.',
    dropzoneBrowseFiles: 'Select Files',
    dropzoneBrowseFolder: 'Select Folder',
    dropzonePasteClipboard: 'Paste Clipboard',
    dropzoneCamera: 'Capture Camera',
    localOnlyMode: 'Local-Only Mode',
    localOnlyEnabled: 'Local-Only Active (0 uploads)',
    localOnlyDisabled: 'Hybrid Mode (Device-First)',
    localOnlyBlockedMsg: 'Local-Only Mode is enabled. Disable Local-Only Mode to run tools requiring temporary isolated server processing.',
    processedOnDevice: 'Processed on your device',
    serverProcessingRequired: 'Temporary secure server processing required',
    recentTools: 'Recently Used',
    favoriteTools: 'Favorites',
    recommendedActions: 'Recommended for Your Files',
    toolDirectory: 'Tool Directory',
    commandPaletteHint: 'Command Palette',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeSystem: 'System',
    processButton: 'Process Files',
    cancelButton: 'Cancel',
    retryButton: 'Retry',
    resetButton: 'Reset Settings',
    downloadButton: 'Download Output',
    deleteTempButton: 'Delete Temporary Files Now',
    addMoreFiles: 'Add More Files',
    continueWithTool: 'Continue with Another Tool',
    originalSize: 'Original Size',
    outputSize: 'Output Size',
    savedLabel: 'Saved',
    noFilesSelected: 'Select or drop one or more files to begin.',
    privacyGuarantee: 'No accounts. No watermarks. Automatic 30-minute cleanup for server jobs.',
    clearWorkspace: 'Clear All'
  },
  hi: {
    brandTagline: 'आपकी फाइलें। आपके नियम।',
    heroTitle: 'आपकी फाइलें। आपके नियम।',
    heroSubtitle: 'एक ही कार्यक्षेत्र में फाइलों को बदलें, संपादित करें, कंप्रेस करें और बनाएं।',
    navAllTools: 'सभी टूल',
    navPdf: 'PDF',
    navDocuments: 'दस्तावेज़',
    navImages: 'इमेज',
    navCompress: 'कंप्रेस',
    navWorkflows: 'वर्कफ़्लो',
    navApplicationKit: 'एप्लिकेशन किट',
    searchPlaceholder: 'टूल, प्रारूप या कार्य खोजें…',
    dropzoneTitle: 'फाइलें या फ़ोल्डर यहाँ छोड़ें, या क्लिपबोर्ड से पेस्ट करें',
    dropzoneSubtitle: 'वास्तविक बाइनरी सिग्नेचर पहचान — केवल एक्सटेंशन पर निर्भर नहीं।',
    dropzoneBrowseFiles: 'फाइलें चुनें',
    dropzoneBrowseFolder: 'फ़ोल्डर चुनें',
    dropzonePasteClipboard: 'क्लिपबोर्ड पेस्ट',
    dropzoneCamera: 'कैमरा कैप्चर',
    localOnlyMode: 'केवल लोकल मोड',
    localOnlyEnabled: 'केवल लोकल सक्रिय (0 अपलोड)',
    localOnlyDisabled: 'हाइब्रिड मोड (डिवाइस-प्रथम)',
    localOnlyBlockedMsg: 'केवल लोकल मोड सक्रिय है। सर्वर-आधारित टूल चलाने के लिए इसे बंद करें।',
    processedOnDevice: 'आपके डिवाइस पर प्रोसेस किया जाता है',
    serverProcessingRequired: 'अस्थायी सुरक्षित सर्वर प्रोसेसिंग आवश्यक',
    recentTools: 'हाल ही में प्रयुक्त',
    favoriteTools: 'पसंदीदा',
    recommendedActions: 'आपकी फाइलों के लिए अनुशंसित कार्य',
    toolDirectory: 'टूल निर्देशिका',
    commandPaletteHint: 'कमांड पैलेट',
    themeLight: 'लाइट',
    themeDark: 'डार्क',
    themeSystem: 'सिस्टम',
    processButton: 'प्रोसेस शुरू करें',
    cancelButton: 'रद्द करें',
    retryButton: 'पुनः प्रयास करें',
    resetButton: 'सेटिंग्स रीसेट करें',
    downloadButton: 'आउटपुट डाउनलोड करें',
    deleteTempButton: 'अस्थायी फाइलें तुरंत हटाएं',
    addMoreFiles: 'और फाइलें जोड़ें',
    continueWithTool: 'अन्य टूल के साथ जारी रखें',
    originalSize: 'मूल आकार',
    outputSize: 'नया आकार',
    savedLabel: 'बचत',
    noFilesSelected: 'शुरू करने के लिए एक या अधिक फाइलें चुनें।',
    privacyGuarantee: 'कोई खाता नहीं। कोई वॉटरमार्क नहीं। सर्वर फाइलों की 30 मिनट में स्वचालित सफाई।',
    clearWorkspace: 'सब साफ करें'
  }
};

export function getDictionary(locale: Locale): Dictionary {
  return TRANSLATIONS[locale] ?? TRANSLATIONS.en;
}
