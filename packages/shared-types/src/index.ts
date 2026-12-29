import { z } from 'zod';

export type FileFormat =
  | 'pdf'
  | 'docx'
  | 'doc'
  | 'xlsx'
  | 'xls'
  | 'pptx'
  | 'ppt'
  | 'odt'
  | 'ods'
  | 'odp'
  | 'txt'
  | 'rtf'
  | 'csv'
  | 'json'
  | 'html'
  | 'md'
  | 'epub'
  | 'jpg'
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'avif'
  | 'heic'
  | 'heif'
  | 'bmp'
  | 'tiff'
  | 'gif'
  | 'svg'
  | 'ico'
  | 'jfif'
  | 'psd'
  | 'raw'
  | 'zip'
  | 'unknown';

export type ToolCategory =
  | 'pdf'
  | 'word'
  | 'excel'
  | 'powerpoint'
  | 'images'
  | 'privacy'
  | 'compression';

export type ProcessingLocation = 'browser' | 'server';

export type ImplementationStatus = 'verified' | 'ready' | 'limited';

export type Locale = 'en' | 'hi';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface LocalizedText {
  en: string;
  hi: string;
}

export interface InspectedFile {
  id: string;
  name: string;
  sanitizedName: string;
  size: number;
  detectedFormat: FileFormat;
  declaredExtension: string;
  extensionMismatch: boolean;
  mimeType: string;
  isEmpty: boolean;
  isEncryptedPdf?: boolean;
  pageCount?: number;
  width?: number;
  height?: number;
  hasTransparency?: boolean;
  isAnimated?: boolean;
  warnings: string[];
  recommendedToolIds: string[];
}

export type ToolConfigFieldType =
  | 'select'
  | 'number'
  | 'boolean'
  | 'text'
  | 'color'
  | 'range'
  | 'password';

export interface ToolConfigOption {
  value: string;
  label: LocalizedText;
}

export interface ToolConfigField {
  key: string;
  type: ToolConfigFieldType;
  label: LocalizedText;
  description?: LocalizedText;
  defaultValue: string | number | boolean;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  options?: ToolConfigOption[];
}

export interface ToolFaqItem {
  question: LocalizedText;
  answer: LocalizedText;
}

export interface ToolLimits {
  maxFileSizeBytes: number;
  maxFiles: number;
  maxPages?: number;
  maxPixels?: number;
}

export interface ToolDefinition {
  id: string;
  slug: string;
  category: ToolCategory;
  title: LocalizedText;
  shortTitle: LocalizedText;
  description: LocalizedText;
  instructions: LocalizedText;
  inputFormats: FileFormat[];
  outputFormats: FileFormat[];
  browserCapable: boolean;
  serverCapable: boolean;
  defaultLocation: ProcessingLocation;
  limits: ToolLimits;
  engine: string;
  previewRenderer: 'pdf' | 'image' | 'document' | 'spreadsheet' | 'slides' | 'text' | 'comparison' | 'workflow' | 'kit';
  workflowCompatible: boolean;
  relatedToolIds: string[];
  configFields: ToolConfigField[];
  status: ImplementationStatus;
  limitations: LocalizedText;
  faqs: ToolFaqItem[];
  keywords: string[];
}

export interface ProcessingProgress {
  stage: string;
  determinate: boolean;
  current?: number;
  total?: number;
  detail?: string;
}

export interface ProcessedArtifact {
  id: string;
  filename: string;
  mimeType: string;
  format: FileFormat;
  size: number;
  originalSize?: number;
  width?: number;
  height?: number;
  pageCount?: number;
  qualityApplied?: number;
  warnings?: string[];
  metadata?: Record<string, string | number | boolean>;
  jobId?: string;
  jobToken?: string;
  downloadUrl?: string;
  expiresAt?: string;
}

export const WorkflowStepSchema = z.object({
  id: z.string().min(1).max(64),
  toolId: z.string().min(1).max(64),
  label: z.string().min(1).max(120),
  config: z.record(z.union([z.string(), z.number(), z.boolean()])).default({})
});

export const WorkflowDefinitionSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  description: z.string().max(400).default(''),
  version: z.literal(1).default(1),
  steps: z.array(WorkflowStepSchema).min(1).max(20),
  createdAt: z.string().optional()
});

export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;
export type WorkflowDefinition = z.infer<typeof WorkflowDefinitionSchema>;

export interface ApplicationKitImageRule {
  widthPx: number;
  heightPx: number;
  minBytes: number;
  maxBytes: number;
  format: 'jpg' | 'png' | 'webp';
  background: 'white' | 'transparent' | 'light-blue' | 'original';
  lockAspectRatio: boolean;
}

export interface ApplicationKitDocumentRule {
  maxBytes: number;
  format: 'pdf';
  maxPages?: number;
}

export interface ApplicationKitPreset {
  id: string;
  name: LocalizedText;
  category: string;
  verifiedSource?: string;
  verifiedDate?: string;
  isUserTemplate: boolean;
  photo: ApplicationKitImageRule;
  signature: ApplicationKitImageRule;
  document: ApplicationKitDocumentRule;
}

export interface ComplianceCheckItem {
  id: string;
  label: string;
  expected: string;
  actual: string;
  passed: boolean;
}

export interface ComplianceReport {
  itemType: 'photo' | 'signature' | 'document';
  filename: string;
  allPassed: boolean;
  checks: ComplianceCheckItem[];
}

export interface ServerCapabilities {
  status: 'ok' | 'degraded';
  libreOfficeAvailable: boolean;
  tesseractAvailable: boolean;
  tesseractLanguages: string[];
  rapidOcrAvailable: boolean;
  heifAvailable: boolean;
  avifAvailable: boolean;
  supportedImageInputs: FileFormat[];
  supportedImageOutputs: FileFormat[];
  maxUploadBytes: number;
  jobTtlSeconds: number;
}
