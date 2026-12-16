import type { OrderData, Product } from './orders';
import type { FeatureCollection, Point, Polygon } from 'geojson';

export type BuildingFunction =
  | 'industrial'
  | 'warehouse'
  | 'culture'
  | 'administrative'
  | 'research'
  | 'retail'
  | 'sport'
  | 'other';

export type BuildingFeatureProps = {
  address: string;
  year_built: number;
  original_function: BuildingFunction;
  area_total_m2: number;
  source: 'base' | 'user';
  is_demo: boolean;
};

export type ClusterProps = { cluster: true; count: number };

export type BuildingsResponse = FeatureCollection<Polygon | Point, BuildingFeatureProps | ClusterProps>;

export type BBox = [minLon: number, minLat: number, maxLon: number, maxLat: number];

export type AccuracyLevel = 'low' | 'mid' | 'high';

export type BuildingContext = {
  metro_name: string;
  metro_dist_m: number;
  transit_index: number;
  social_500m: number;
  commercial_density: number;
  business_activity: number;
  /** Когда метрики окружения пересчитаны. */
  updated_at?: string;
};

export type ZoneEffect = 'restriction' | 'check' | 'info';

/** Зона с особыми условиями, пересекающая участок (РГИС, НСПД). */
export type Zone = { code: string; title: string; effect: ZoneEffect; note: string };

export type BuildingZones = {
  items: Zone[];
  source: string;
  checked_on: string;
  /** Слой сгенерирован по правилам, а не загружен из РГИС. */
  demo: boolean;
};

export type YearSource = 'osm' | 'manual' | 'generated' | 'user';

export type BuildingCard = {
  locked?: boolean;
  id: number;
  address: string;
  name: string | null;
  year_built: number;
  original_function: BuildingFunction;
  floors: number;
  area_total_m2: number;
  area_site_m2: number;
  area_footprint_m2: number;
  vri: string;
  pzz_zone: string;
  is_okn: boolean;
  legal_status: string;
  source: 'base' | 'user';
  is_demo: boolean;
  geometry: Polygon;
  center: [number, number];
  context: BuildingContext;
  accuracy: { level: AccuracyLevel; docs_pending: number; docs_accepted: number; latest_accepted_on?: string | null };
  my_report_id: string | null;
  created_at?: string;
  year_source?: YearSource;
  /** null — пересечения с зонами не проверялись. */
  zones?: BuildingZones | null;
};

export type SearchHit = {
  id: number;
  address: string;
  name: string | null;
  year_built: number;
  original_function: BuildingFunction;
  is_demo: boolean;
  source: 'base' | 'user';
  center: [number, number];
};

export type NumRange = { min: number; max: number };

export type TEPValues = { area_total_m2: number; area_rentable_m2: number; floors: number; parking: number };

export type Scenario = {
  title: string;
  function_code: string;
  scale: 'local' | 'city';
  description: string;
  tep: { before: TEPValues; after: TEPValues };
  zoning: { function: string; share: number }[];
  economics: { capex_rub: NumRange; term_months: NumRange; revenue_year_rub: NumRange; payback_years: NumRange };
  risks: string[];
  assumptions?: { capex_per_m2_rub: number; rent_rub_m2_month: number; occupancy: number; noi_share: number };
  feasibility?: FeasibilityVerdict;
  pros?: string[];
  cons?: string[];
  evidence?: { confirmed: string[]; missing: string[] };
};

/** Реализуемо, нужна проверка, есть ограничение. */
export type Feasibility = 'feasible' | 'check' | 'restricted';

export type FeasibilityVerdict = { status: Feasibility; checks: { status: Feasibility; text: string }[] };

/** Элемент здания, чьё состояние может сдвинуть бюджет; reserve — % капвложений. */
export type TechRisk = { element: string; note: string; reserve: NumRange };

export type EngineOutput = {
  summary: string;
  scenarios: Scenario[];
  methodology: string;
  accuracy_level: AccuracyLevel;
  warnings: string[];
  tech_risks?: TechRisk[];
  next_steps?: string[];
};

export type ReportShare = { token: string; shared_at: string };
export type ScenarioAssumptions = NonNullable<Scenario['assumptions']>;
export type ScenarioFunction = { code: string; title: string };
export type ScenarioVariant = { id: string; name: string; scenario: Scenario; engine_version: string; created_at: string };

export type ReportStatus = 'queued' | 'running' | 'ready' | 'failed';

export type Report = {
  order?: OrderData;
  id: string;
  kind: 'demo' | 'user' | 'shared';
  status: ReportStatus;
  accuracy_level: AccuracyLevel;
  engine_version: string;
  created_at: string;
  finished_at: string | null;
  refined: boolean;
  building: BuildingCard;
  result: EngineOutput | null;
  /** Открытая ссылка на отчёт; приходит только владельцу. */
  share?: ReportShare;
  can_share?: boolean;
  variants?: ScenarioVariant[];
  dossier?: DossierDocument[];
  information_as_of?: string;
  information_request?: InformationRequest;
  mock_data?: boolean;
};

export type DemoBuilding = { id: number; address: string; name: string | null; center: [number, number] };

export type MyReport = {
  product?: Product;
  order_id?: string;
  id: string;
  building_id: number;
  address: string;
  name: string | null;
  original_function: BuildingFunction;
  year_built: number;
  status: ReportStatus;
  accuracy_level: AccuracyLevel;
  created_at: string;
  finished_at: string | null;
  versions: number;
};

export type DocKind = 'survey' | 'expertise' | 'other' | 'urban_plan' | 'cadastral_plan' | 'technical_passport' | 'engineering_survey' | 'network_tu' | 'network_contract';
export type UtilityResource = 'electricity' | 'gas' | 'water' | 'heat';
export type DocumentDetails = { issuer?: string; valid_until?: string; provider_role?: 'owner' | 'representative'; resource?: UtilityResource; capacity?: string; reference?: string; facts?: { label: string; value: string }[]; source_form?: 'digital' | 'scan' | 'handwritten' };
export type DossierDocument = { id?: string; file_name?: string; mime?: string; kind: DocKind; issued_on: string; details: DocumentDetails; own: boolean; demo?: boolean; preview_url?: string };
export type InformationRequest = { items: string[]; created_at: string };
export type ReviewStatus = 'pending' | 'accepted' | 'rejected';

export type Doc = {
  id: string;
  building_id: number;
  address: string;
  kind: DocKind;
  issued_on: string;
  file_name: string;
  mime: string;
  size: number;
  status: ReviewStatus;
  review_comment: string | null;
  created_at: string;
  details?: DocumentDetails;
};

export type ObjectRequest = {
  id: string;
  building_id: number;
  address: string;
  status: ReviewStatus;
  comment: string | null;
  review_comment: string | null;
  created_at: string;
};
