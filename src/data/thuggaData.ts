export type PeriodId = 'present' | 'numidian' | 'roman' | 'byzantine';
export type LandmarkId = 'capitolium' | 'theatre' | 'mausoleum';
export type ArtefactId =
  | 'numidian-coin'
  | 'punic-amphora'
  | 'corinthian-capital'
  | 'bilingual-stele'
  | 'victory-relief';

export interface HistoricalPeriodInfo {
  id: PeriodId;
  order: number;
  label: string;
  shortLabel: string;
  dateRange: string;
  summary: string;
  interpretationNotice: string;
  sunElevationDeg: number;
  atmosphereTint: string;
}

export interface ArchitecturalDetail {
  label: string;
  fact: string;
  focusLocal?: { x: number; y: number; z: number };
}

export interface LandmarkRecord {
  id: LandmarkId;
  name: string;
  latinName: string;
  era: string;
  conciseSummary: string;
  evidenceNote: string;
  interpretationNote: string;
  uncertaintyNote: string;
  architecturalDetails: ArchitecturalDetail[];
  periodNotes: Record<PeriodId, string>;
}

export interface ArtefactRecord {
  id: ArtefactId;
  name: string;
  category: 'Coin' | 'Pottery' | 'Architectural Fragment' | 'Inscription' | 'Sculpture';
  periodAffinity: PeriodId;
  landmarkAffinity: LandmarkId;
  material: string;
  dimensions: string;
  evidenceSummary: string;
  historicalContext: string;
}

export interface VistaPoint {
  id: 'arrival' | LandmarkId;
  label: string;
  position: { x: number; z: number };
  lookAt: { x: number; z: number };
}

export const HISTORICAL_PERIODS: readonly HistoricalPeriodInfo[] = [
  {
    id: 'present',
    order: 1,
    label: 'Present-day Dougga',
    shortLabel: 'Present',
    dateRange: 'Modern UNESCO Site',
    summary:
      'Stabilized limestone ruins terraced across a wind-swept Tunisian ridge, revealing overlapping Numidian, Roman, and Byzantine strata.',
    interpretationNotice:
      'Simplified archaeological survey state based on surviving standing masonry and excavated foundations.',
    sunElevationDeg: 34,
    atmosphereTint: '#d8e3ec',
  },
  {
    id: 'numidian',
    order: 2,
    label: 'Numidian & Punic Heritage',
    shortLabel: 'Numidian',
    dateRange: '4th – 1st Century BCE',
    summary:
      'Royal Numidian and Punic-influenced settlement prior to Roman monumentalization, anchored by the tower mausoleum of Ateban.',
    interpretationNotice:
      'Historical interpretation: early terrace walls and shrine footprints are reconstructed from epigraphic and funerary evidence.',
    sunElevationDeg: 28,
    atmosphereTint: '#e2dccd',
  },
  {
    id: 'roman',
    order: 3,
    label: 'Roman Monumental City',
    shortLabel: 'Roman',
    dateRange: '2nd – 3rd Century CE',
    summary:
      'Prosperous municipium and colonia of Africa Proconsularis: intact Capitolium pediment, colonnaded forum, and full Theatre scaenae frons.',
    interpretationNotice:
      'Historical interpretation: upper entablatures, timber roofs, and portico finishes represent scholarly architectural reconstructions.',
    sunElevationDeg: 42,
    atmosphereTint: '#dce6ee',
  },
  {
    id: 'byzantine',
    order: 4,
    label: 'Byzantine Period',
    shortLabel: 'Byzantine',
    dateRange: '6th – 7th Century CE',
    summary:
      'Under Emperor Justinian I, defenders fortified the forum core around the Capitolium using spolia blocks stripped from earlier civic monuments.',
    interpretationNotice:
      'Historical interpretation: defensive curtain walls and reused masonry courses follow surviving Byzantine citadel traces around the forum.',
    sunElevationDeg: 24,
    atmosphereTint: '#d2dbe3',
  },
] as const;

export const LANDMARKS: Record<LandmarkId, LandmarkRecord> = {
  capitolium: {
    id: 'capitolium',
    name: 'The Capitolium',
    latinName: 'Templum Capitolinum',
    era: '166–167 CE (Reign of Marcus Aurelius & Lucius Verus)',
    conciseSummary:
      'A prostyle hexastyle Corinthian temple dedicated to the Capitoline Triad — Jupiter, Juno, and Minerva — dominating Thugga’s civic forum.',
    evidenceNote:
      'Surviving in situ: six monolithic fluted limestone columns (~8 m), the cella walls, sculpted tympanum eagle apotheosis, and dedicatory frieze.',
    interpretationNote:
      'In the Roman reconstruction, the missing timber-and-tile gable roof and coffered pronaos ceiling are restored as a scholarly model; in the Byzantine layer, spolia defensive walls enclose its podium.',
    uncertaintyNote:
      'Exact painted polychromy of the pediment relief and interior cult statue arrangement remain unverified by surviving fragments.',
    architecturalDetails: [
      {
        label: 'Hexastyle Pronaos',
        fact: 'Four front Corinthian columns plus two side return columns supporting a carved architrave.',
        focusLocal: { x: 0, y: 4.5, z: 5.5 },
      },
      {
        label: 'Tympanum Relief',
        fact: 'Depicts an eagle bearing a figure skyward, interpreted as the apotheosis of Emperor Antoninus Pius.',
        focusLocal: { x: 0, y: 9.0, z: 5.9 },
      },
      {
        label: 'Spolia Citadel',
        fact: '6th-century Byzantine engineers incorporated the temple podium into a defensive fort.',
        focusLocal: { x: -5.2, y: 3.1, z: 5.8 },
      },
    ],
    periodNotes: {
      present:
        'Six Corinthian columns and the cella wall stand intact above the ruined forum pavement; the roof and Byzantine walls remain largely dismantled.',
      numidian:
        'Before 166 CE, this plateau held earlier indigenous and Punic-era civic/sacred terraces prior to Roman imperial construction.',
      roman:
        'Interpretative reconstruction: full gabled roof, gilded bronze dedicatory lettering, and colonnaded forum framing the triad sanctuary.',
      byzantine:
        'Interpretative reconstruction: heavy spolia fortification walls encircle the Capitolium podium, converting the civic sanctuary into a citadel.',
    },
  },
  theatre: {
    id: 'theatre',
    name: 'The Roman Theatre',
    latinName: 'Theatrum Thuggense',
    era: '168–169 CE (Financed by P. Marcius Quadratus)',
    conciseSummary:
      'Carved directly into the eastern limestone slope, seating roughly 3,500 spectators overlooking the valley of Oued Khalled.',
    evidenceNote:
      'Surviving in situ: nineteen tiers of semicircular cavea seating, paved orchestra, lower podium, and re-erected marble/limestone columns of the stage backdrop.',
    interpretationNote:
      'The Roman layer reconstructs the two-story scaenae frons colonnade and timber stage roof; earlier layers show the natural terraced hillside prior to excavation.',
    uncertaintyNote:
      'Whether an upper wooden velarium (sun awning) spanned the summa cavea is inferred from comparable North African theatres rather than local sockets.',
    architecturalDetails: [
      {
        label: 'Hillside Cavea',
        fact: 'Semicircular limestone tiers anchored into bedrock for natural acoustics.',
        focusLocal: { x: 0, y: 2.6, z: -7.5 },
      },
      {
        label: 'Scaenae Frons',
        fact: 'Columned architectural backdrop framing three ceremonial stage doorways.',
        focusLocal: { x: 0, y: 3.8, z: 3.0 },
      },
      {
        label: 'Civic Patronage',
        fact: 'Inscriptions record local notable P. Marcius Quadratus funding construction for the city.',
        focusLocal: { x: 0, y: 1.1, z: 1.85 },
      },
    ],
    periodNotes: {
      present:
        'Semicircular stone seating tiers and restored stage columns frame open views across the olive-dotted valley.',
      numidian:
        'Before the Roman theatre was cut in 168 CE, this natural limestone slope formed part of the upper Numidian settlement edge.',
      roman:
        'Interpretative reconstruction: complete multi-tiered scaenae frons stage wall, projecting cornice, and shaded portico gallery.',
      byzantine:
        'During late antiquity, theatrical performances waned and sections of cut stone from upper porticos were quarried for nearby defenses.',
    },
  },
  mausoleum: {
    id: 'mausoleum',
    name: 'The Libyco-Punic Mausoleum',
    latinName: 'Mausoleum of Ateban',
    era: '2nd Century BCE (Hellenistic-Punic / Numidian Kingdom)',
    conciseSummary:
      'A 21-meter monumental tower tomb honoring the Numidian nobleman Ateban, blending Punic, Greek, and Egyptian architectural traditions.',
    evidenceNote:
      'Surviving & restored (1908–1910): stepped crepidoma, lower false-windowed podium, engaged Aeolic/Ionic pilasters, upper pavilion, and pyramidal spire.',
    interpretationNote:
      'In 1842, Thomas Reade removed its bilingual Libyco-Punic/Punic inscription (now in the British Museum), damaging the monument until its early-20th-century anastylosis.',
    uncertaintyNote:
      'Exact placement of the carved corner equestrian/lion reliefs and full original stucco finish are partly reconstructed from surviving blocks.',
    architecturalDetails: [
      {
        label: 'Bilingual Inscription',
        fact: 'Named Ateban, son of Ypmt, alongside builders of Numidian and Punic heritage.',
        focusLocal: { x: 0, y: 3.05, z: 1.9 },
      },
      {
        label: 'Stepped Spire',
        fact: 'Pyramidal crown reflecting Punic-Hellenistic funerary iconography.',
        focusLocal: { x: 0, y: 10.6, z: 0 },
      },
      {
        label: 'Engaged Orders',
        fact: 'Fluted pilasters with Aeolic-Ionic volutes bridging Mediterranean traditions.',
        focusLocal: { x: 1.32, y: 6.6, z: 1.32 },
      },
    ],
    periodNotes: {
      present:
        'Standing restored at the southern ridge following the 1908–1910 anastylosis using original fallen ashlar blocks.',
      numidian:
        'Peak original prominence: towering newly dressed limestone monument presiding over the royal Numidian necropolis.',
      roman:
        'Preserved as a revered ancestral monument on the southern margin of the expanding Roman municipium.',
      byzantine:
        'Weathered sentinel overlooking the valley outside the contracted Byzantine citadel perimeter.',
    },
  },
};

export const ARTEFACTS: Record<ArtefactId, ArtefactRecord> = {
  'numidian-coin': {
    id: 'numidian-coin',
    name: 'Numidian Bronze Coin',
    category: 'Coin',
    periodAffinity: 'numidian',
    landmarkAffinity: 'mausoleum',
    material: 'Cast & struck bronze',
    dimensions: '26 mm diameter · 14.2 g',
    evidenceSummary:
      'Bronze issue characteristic of Numidian royal mints under Massinissa and his successors, bearing a bearded royal profile and galloping horse.',
    historicalContext:
      'Demonstrates Thugga’s integration into Numidian monetary exchange prior to direct Roman provincial administration.',
  },
  'punic-amphora': {
    id: 'punic-amphora',
    name: 'North African Transport Amphora',
    category: 'Pottery',
    periodAffinity: 'roman',
    landmarkAffinity: 'theatre',
    material: 'Fired ochre-red terracotta',
    dimensions: '78 cm height · 34 cm max width',
    evidenceSummary:
      'Cylindrical amphora profile used across Africa Proconsularis to store and transport olive oil and grain.',
    historicalContext:
      'Agricultural surplus from the surrounding Khalled valley funded Thugga’s grand civic buildings in the 2nd century CE.',
  },
  'corinthian-capital': {
    id: 'corinthian-capital',
    name: 'Carved Corinthian Capital Fragment',
    category: 'Architectural Fragment',
    periodAffinity: 'roman',
    landmarkAffinity: 'capitolium',
    material: 'Local yellow-ochre limestone',
    dimensions: '68 cm height · 62 cm abacus span',
    evidenceSummary:
      'Lower bell and acanthus leaf register fractured from a civic portico column near the Forum.',
    historicalContext:
      'Illustrates the skilled local stonecutters who adapted imperial Roman Corinthian proportions to Dougga’s warm limestone.',
  },
  'bilingual-stele': {
    id: 'bilingual-stele',
    name: 'Libyco-Punic & Latin Inscription Block',
    category: 'Inscription',
    periodAffinity: 'numidian',
    landmarkAffinity: 'mausoleum',
    material: 'Dressed grey-buff limestone',
    dimensions: '54 cm × 42 cm × 18 cm',
    evidenceSummary:
      'Epigraphic tablet showcasing parallel Numidian-Libyc script and Punic/Latin civic lettering preserved across Dougga.',
    historicalContext:
      'Dougga’s bilingual inscriptions provided key linguistic evidence allowing scholars to decipher the ancient Libyc alphabet.',
  },
  'victory-relief': {
    id: 'victory-relief',
    name: 'Winged Victory Architectural Relief',
    category: 'Sculpture',
    periodAffinity: 'byzantine',
    landmarkAffinity: 'capitolium',
    material: 'Carved warm limestone',
    dimensions: '58 cm × 44 cm × 22 cm',
    evidenceSummary:
      'Draped winged figure carved in medium relief, typical of triumphal civic arches and reused as spolia in late-antique masonry.',
    historicalContext:
      'Shows how Roman monumental sculpture was later incorporated into the 6th-century Byzantine fortification walls.',
  },
};

export const VISTAS: readonly VistaPoint[] = [
  {
    id: 'arrival',
    label: 'Arrival Terrace',
    position: { x: 0, z: 0 },
    lookAt: { x: 0, z: -23 },
  },
  {
    id: 'capitolium',
    label: 'Capitolium Forum',
    position: { x: 0, z: -12.5 },
    lookAt: { x: 0, z: -23 },
  },
  {
    id: 'theatre',
    label: 'Roman Theatre',
    position: { x: 14, z: -13 },
    lookAt: { x: 24, z: -19 },
  },
  {
    id: 'mausoleum',
    label: 'Punic Mausoleum',
    position: { x: -11.5, z: -22 },
    lookAt: { x: -19, z: -30 },
  },
] as const;

export const CURATED_ARCHAEOLOGICAL_CONTEXT = `
CURATED KNOWLEDGE BASE — DOUGGA (ANCIENT THUGGA), TUNISIA:
- Location & Recognition: Hilltop archaeological site in northwestern Tunisia overlooking the Oued Khalled valley; inscribed as a UNESCO World Heritage Site (1997) for its exceptional preservation of a small Roman-Numidian town.
- Chronological Strata:
  1. Numidian & Punic (4th–1st c. BCE): Royal Numidian town ("TBGG" / Thugga) influenced by Carthage and Hellenistic aesthetics. Flagship monument: Libyco-Punic Mausoleum of Ateban (2nd c. BCE, 21 m tall).
  2. Roman Municipium & Colonia (1st–3rd c. CE): Civic prosperity rooted in olive oil and grain wealth. Flagship monuments: Capitolium (166–167 CE, Marcus Aurelius & Lucius Verus, dedicated to Jupiter, Juno, Minerva) and Roman Theatre (168–169 CE, ~3,500 seats, funded by P. Marcius Quadratus).
  3. Byzantine (6th–7th c. CE): After Vandal rule, Byzantine forces under Justinian built a compact defensive fortress around the forum/Capitolium using spolia from older structures.
  4. Present-day Site: Stabilized stone ruins amid olive groves and limestone terraces.
- Epistemic Rules:
  - Always distinguish confirmed archaeological evidence (standing columns, inscriptions, foundations) from historical interpretations (reconstructed timber roofs, painted surfaces, exact crowd figures).
  - Never fabricate quotations, inscription texts not listed above, or imaginary excavations.
`.trim();
