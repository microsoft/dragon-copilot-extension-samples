/**
 * Selectable values and field defaults for radiologists manifests.
 *
 * Single source of truth for both the CLI's interactive prompts and the
 * Extensions Sandbox wizard, so the two offer exactly the same options.
 * Part of the pure manifest core — see `./types.ts`.
 */
import type { Capability, ManifestChoice, ToolType } from './types.js';

export const REPORT_CONTENT_TYPE = 'application/vnd.ms-dragon.rad.report+json';
export const PATIENT_INFORMATION_CONTENT_TYPE = 'application/vnd.ms-dragon.rad.patient-information+json';
export const DRAFT_REPORT_CONTENT_TYPE = 'application/vnd.ms-dragon.rad.draft-report+json';

/** The output media type the default capability produces. */
export const DEFAULT_OUTPUT_CONTENT_TYPE = 'application/vnd.ms-dragon.rad.quality-check-result+json';

/** Payload schema version (major.minor) applied to generated inputs and outputs. */
export const DEFAULT_PAYLOAD_SCHEMA_VERSION = '1.0';

export const DEFAULT_TOOL_TYPE: ToolType = 'contractBased';
export const DEFAULT_CAPABILITY: Capability = 'qualityCheck';

export const INPUT_TYPE_CHOICES: ManifestChoice[] = [
  { name: 'Radiology Report', value: REPORT_CONTENT_TYPE },
  { name: 'Patient Information', value: PATIENT_INFORMATION_CONTENT_TYPE },
];

export const OUTPUT_TYPE_CHOICES: ManifestChoice[] = [
  { name: 'Report Optimization Result', value: DEFAULT_OUTPUT_CONTENT_TYPE },
  { name: 'Pre-Draft Report', value: DRAFT_REPORT_CONTENT_TYPE },
];

export const TOOL_TYPE_CHOICES: ManifestChoice<ToolType>[] = [
  { name: 'Contract Based (Dragon Copilot calls your endpoint)', value: DEFAULT_TOOL_TYPE },
  { name: 'Partner Initiated (you submit results to Dragon Copilot)', value: 'partnerInitiated' },
];

export const CAPABILITY_CHOICES: ManifestChoice<Capability>[] = [
  { name: 'Report Optimization', value: DEFAULT_CAPABILITY },
  { name: 'Pre-Draft Report Generation', value: 'preDraftReportGeneration' },
];

/**
 * The capabilities each tool type can implement. qualityCheck needs an endpoint for Dragon Copilot
 * to call, and preDraftReportGeneration is submitted by the partner and read back from storage, so
 * neither capability works under the other tool type.
 */
export const TOOL_TYPE_CAPABILITIES: Record<ToolType, readonly Capability[]> = {
  contractBased: ['qualityCheck'],
  partnerInitiated: ['preDraftReportGeneration'],
};

export const BODY_PART_CHOICES: ManifestChoice[] = [
  { name: 'Abdomen', value: 'ABDOMEN' },
  { name: 'Abdominal Aorta', value: 'ABDOMINALAORTA' },
  { name: 'Adrenal Gland', value: 'ADRENAL' },
  { name: 'Ankle', value: 'ANKLE' },
  { name: 'Bile Duct', value: 'BILEDUCT' },
  { name: 'Biliary Tract', value: 'BILIARYTRACT' },
  { name: 'Bladder', value: 'BLADDER' },
  { name: 'Brachial Artery', value: 'BRACHIALA' },
  { name: 'Brain', value: 'BRAIN' },
  { name: 'Breast', value: 'BREAST' },
  { name: 'C-Spine', value: 'CSPINE' },
  { name: 'Carotid Artery', value: 'CAROTID' },
  { name: 'Chest', value: 'CHEST' },
  { name: 'Coccyx', value: 'COCCYX' },
  { name: 'Colon', value: 'COLON' },
  { name: 'Coronary Artery', value: 'CORONARYARTERY' },
  { name: 'Ear', value: 'EAR' },
  { name: 'Elbow', value: 'ELBOW' },
  { name: 'External Carotid Artery', value: 'ECA' },
  { name: 'Face', value: 'FACE' },
  { name: 'Foot', value: 'FOOT' },
  { name: 'Forearm', value: 'FOREARM' },
  { name: 'Gallbladder', value: 'GALLBLADDER' },
  { name: 'Hand', value: 'HAND' },
  { name: 'Head', value: 'HEAD' },
  { name: 'Heart', value: 'HEART' },
  { name: 'Hip', value: 'HIP' },
  { name: 'Inferior Vena Cava', value: 'INFVENACAVA' },
  { name: 'Kidney', value: 'KIDNEY' },
  { name: 'Knee', value: 'KNEE' },
  { name: 'L-Spine', value: 'LSPINE' },
  { name: 'Larynx', value: 'LARYNX' },
  { name: 'Liver', value: 'LIVER' },
  { name: 'Lung', value: 'LUNG' },
  { name: 'Mastoid', value: 'MASTOID' },
  { name: 'Neck', value: 'NECK' },
  { name: 'Pancreas', value: 'PANCREAS' },
  { name: 'Parathyroid', value: 'PARATHYROID' },
  { name: 'Pelvis', value: 'PELVIS' },
  { name: 'Pharynx', value: 'PHARYNX' },
  { name: 'Prostate', value: 'PROSTATE' },
  { name: 'Pulmonary Artery', value: 'PULMONARYA' },
  { name: 'Rectum', value: 'RECTUM' },
  { name: 'Rib', value: 'RIB' },
  { name: 'Sacroiliac Joint', value: 'SIJOINT' },
  { name: 'Sacrum', value: 'SSPINE' },
  { name: 'Shoulder', value: 'SHOULDER' },
  { name: 'Sinus', value: 'SINUS' },
  { name: 'Skull', value: 'SKULL' },
  { name: 'Small Intestine', value: 'SMALLINTESTINE' },
  { name: 'Spine', value: 'SPINE' },
  { name: 'Spleen', value: 'SPLEEN' },
  { name: 'Stomach', value: 'STOMACH' },
  { name: 'Superior Vena Cava', value: 'SVC' },
  { name: 'T-Spine', value: 'TSPINE' },
  { name: 'Temporomandibular Joint', value: 'TMJ' },
  { name: 'Testis', value: 'TESTIS' },
  { name: 'Thigh', value: 'THIGH' },
  { name: 'Thoracic Aorta', value: 'THORACICAORTA' },
  { name: 'Thyroid', value: 'THYROID' },
  { name: 'Vertebral Artery', value: 'VERTEBRALA' },
  { name: 'Whole Body', value: 'WHOLEBODY' },
  { name: 'Wrist', value: 'WRIST' },
];

export const MODALITY_CHOICES: ManifestChoice[] = [
  { name: 'CT - Computed Tomography', value: 'CT' },
  { name: 'MG - Mammography', value: 'MG' },
  { name: 'MR - MRI', value: 'MR' },
  { name: 'NM - Nuclear Medicine', value: 'NM' },
  { name: 'PT - PET', value: 'PT' },
  { name: 'RF - Fluoroscopy', value: 'RF' },
  { name: 'US - Ultrasound', value: 'US' },
];

/** Field defaults offered by the CLI wizard and pre-filled in the sandbox wizard. */
export const MANIFEST_DEFAULTS = {
  extensionName: 'myRadiologistsExtension',
  extensionDescription: 'A Dragon Copilot radiologists extension',
  version: '0.0.1',
  radiologistsExtensibilityApiVersion: '1.0.0',
  toolName: 'myRadiologistsTool',
  toolDescription: 'Processes radiology reports and imaging data',
  endpoint: 'https://api.example.com/radiologists/v1/process',
  outputName: 'qualityCheckResult',
  outputDescription: 'Report optimization result',
  schemaVersion: DEFAULT_PAYLOAD_SCHEMA_VERSION,
} as const;

/** The output each capability produces, and the name and description offered for it. */
export const CAPABILITY_OUTPUT: Record<Capability, { contentType: string; name: string; description: string }> = {
  qualityCheck: {
    contentType: DEFAULT_OUTPUT_CONTENT_TYPE,
    name: MANIFEST_DEFAULTS.outputName,
    description: MANIFEST_DEFAULTS.outputDescription,
  },
  preDraftReportGeneration: {
    contentType: DRAFT_REPORT_CONTENT_TYPE,
    name: 'preDraftReportResult',
    description: 'Pre-draft radiology report',
  },
};

/**
 * Describes an input content type in generated manifests.
 */
export function getInputDescription(contentType: string): string {
  switch (contentType) {
    case REPORT_CONTENT_TYPE:
      return 'Radiology report from Dragon Copilot';
    case PATIENT_INFORMATION_CONTENT_TYPE:
      return 'Patient demographic information from Dragon Copilot';
    default:
      return 'Data from Dragon Copilot';
  }
}

/**
 * Maps a content-type to a default input name.
 */
export function getInputName(contentType: string, index: number): string {
  switch (contentType) {
    case REPORT_CONTENT_TYPE:
      return 'report';
    case PATIENT_INFORMATION_CONTENT_TYPE:
      return 'patientInformation';
    default:
      return `input-${index + 1}`;
  }
}
