export type DicomModality =
  | 'CT' | 'MG' | 'MR' | 'NM' | 'PT' | 'RF' | 'US';

export type BodyPart =
  | 'ABDOMEN' | 'ABDOMINALAORTA' | 'ADRENAL' | 'ANKLE'
  | 'BILEDUCT' | 'BILIARYTRACT' | 'BLADDER' | 'BRACHIALA'
  | 'BRAIN' | 'BREAST' | 'CAROTID' | 'CHEST' | 'COCCYX'
  | 'COLON' | 'CORONARYARTERY' | 'CSPINE' | 'EAR' | 'ECA'
  | 'ELBOW' | 'FACE' | 'FOOT' | 'FOREARM' | 'GALLBLADDER'
  | 'HAND' | 'HEAD' | 'HEART' | 'HIP' | 'INFVENACAVA'
  | 'KIDNEY' | 'KNEE' | 'LARYNX' | 'LIVER' | 'LSPINE'
  | 'LUNG' | 'MASTOID' | 'NECK' | 'PANCREAS' | 'PARATHYROID'
  | 'PELVIS' | 'PHARYNX' | 'PROSTATE' | 'PULMONARYA' | 'RECTUM'
  | 'RIB' | 'SHOULDER' | 'SIJOINT' | 'SINUS' | 'SKULL'
  | 'SMALLINTESTINE' | 'SPINE' | 'SPLEEN' | 'SSPINE' | 'STOMACH'
  | 'SVC' | 'TESTIS' | 'THIGH' | 'THORACICAORTA' | 'THYROID'
  | 'TMJ' | 'TSPINE' | 'VERTEBRALA' | 'WHOLEBODY' | 'WRIST';

export type InputContentType =
  | 'application/vnd.ms-dragon.rad.report+json'
  | 'application/vnd.ms-dragon.rad.patient-information+json';

export type OutputContentType =
  | 'application/vnd.ms-dragon.rad.quality-check-result+json'
  | 'application/vnd.ms-dragon.rad.draft-report+json';

export interface RelevanceFilteringCriteria {
  relevantBodyParts?: BodyPart[];
  relevantModalities?: DicomModality[];
}

export interface ManifestInput {
  name: string;
  description: string;
  'content-type': InputContentType;
  required?: boolean;
  schemaVersion: string;
}

export interface ManifestOutput {
  name: string;
  description: string;
  'content-type': OutputContentType;
  schemaVersion: string;
}

interface ManifestToolBase {
  name: string;
  description: string;
  outputs: ManifestOutput[];
  relevanceFilteringCriteria?: RelevanceFilteringCriteria;
  configurationTemplate?: Record<string, unknown>;
}

export type ManifestTool = ManifestToolBase & (
  | {
      toolType: 'contractBased';
      capability: 'qualityCheck';
      endpoint: string;
      inputs: ManifestInput[];
    }
  | {
      toolType: 'partnerInitiated';
      capability: 'preDraftReportGeneration';
      endpoint?: string;
      inputs?: ManifestInput[];
    }
);

export interface ManifestAuth {
  tenantId: string;
}

export interface ExtensionManifest {
  name: string;
  description: string;
  version: string;
  radiologistsExtensibilityApiVersion: string;
  auth: ManifestAuth;
  tools: ManifestTool[];
}
