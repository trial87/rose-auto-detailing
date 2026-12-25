export const CATALOG_SEED = [
  {
    id: 'interior-deep',
    category: 'detailing',
    zoneKey: 'interior',
    title: 'Interior Deep Detail',
    summary: 'Deep cabin reset covering vacuuming, brushing, shampooing, and full trash removal — right down to seat rails, vents, and cup holders.',
    includes: [
      'Full trash removal & loose item bagging',
      'Thorough vacuuming including under seats & rails',
      'Detail brushing of vents, seams, buttons & trim',
      'Carpet, mat & upholstery shampooing / extraction',
      'Leather & vinyl wipe-down with satin UV protection'
    ],
    startingPrice: 95,
    priceLabel: 'Starting at $95',
    priceDisclaimer: 'Depends on job — vehicle size, soil level & pet hair affect final quote.',
    sortOrder: 1,
    active: true
  },
  {
    id: 'exterior-decon',
    category: 'detailing',
    zoneKey: 'exterior',
    title: 'Exterior Wash & Decontamination',
    summary: 'Safe multi-stage hand wash, clay bar, and paint decontamination to strip embedded road grime, bug guts, and fallout.',
    includes: [
      'Foam pre-soak & scratch-free two-bucket hand wash',
      'Clay bar treatment for glass-smooth clearcoat',
      'Chemical iron & road-film decontamination',
      'Wheels, tires, lug nuts & wheel wells cleaned',
      'Door jamb wipe-down & streak-free glass'
    ],
    startingPrice: 85,
    priceLabel: 'Starting at $85',
    priceDisclaimer: 'Depends on job — heavy tar, mud, tree sap or oversized trucks vary.',
    sortOrder: 2,
    active: true
  },
  {
    id: 'wax-protection',
    category: 'detailing',
    zoneKey: 'wax',
    title: 'Wax & Paint Gloss Protection',
    summary: 'Hand-applied carnauba wax or synthetic sealant for deep mirror gloss, UV defense, and crisp hydrophobic water beading.',
    includes: [
      'Panel prep wipe for clean bonding',
      'Hand-applied wax or synthetic paint sealant',
      'High-clarity microfiber buff to deep gloss',
      'Exterior plastic & rubber trim dressing'
    ],
    startingPrice: 55,
    priceLabel: 'Starting at $55',
    priceDisclaimer: 'Depends on job — best paired with exterior wash & clay decontamination.',
    sortOrder: 3,
    active: true
  },
  {
    id: 'engine-bay',
    category: 'detailing',
    zoneKey: 'engine',
    title: 'Engine Compartment Detail',
    summary: 'Controlled degreasing, brush agitation, careful low-pressure rinse, and clean non-greasy satin dressing under the hood.',
    includes: [
      'Sensitive electronics & intake masked safely',
      'Citrus degrease & soft-brush grime agitation',
      'Gentle rinse & air-dry blow-out',
      'Dust-resistant satin plastic & hose dressing'
    ],
    startingPrice: 45,
    priceLabel: 'Starting at $45',
    priceDisclaimer: 'Depends on job — heavy oil leaks or caked grease require extra prep.',
    sortOrder: 4,
    active: true
  },
  {
    id: 'full-detail',
    category: 'detailing',
    zoneKey: 'full',
    title: 'Complete Interior + Exterior',
    summary: 'Full inside-and-out transformation combining deep interior restoration with exterior wash, clay bar, decontamination & wax.',
    includes: [
      'Everything in Interior Deep Detail (vac, brush, shampoo, trash)',
      'Everything in Exterior Wash, Clay Bar & Decontamination',
      'Hand wax gloss protection & tire dressing',
      'Door jambs, seals & interior/exterior glass finished'
    ],
    startingPrice: 165,
    priceLabel: 'Starting at $165',
    priceDisclaimer: 'Depends on job — final price confirmed after quick inspection.',
    sortOrder: 5,
    active: true
  },
  {
    id: 'headlight-restore',
    category: 'detailing',
    zoneKey: 'headlights',
    title: 'Headlight Clarity Restoration',
    summary: 'Multi-stage wet sanding, machine compounding, and UV sealant coating to rescue foggy, yellowed headlight lenses.',
    includes: [
      'Masking of surrounding paint & trim',
      'Progressive wet sanding to remove oxidation',
      'Cut & polish compounding for optical clarity',
      'UV-protective clearcoat sealant'
    ],
    startingPrice: 45,
    priceLabel: 'Starting at $45',
    priceDisclaimer: 'Depends on job — covers both lenses; severe cracking may need swap.',
    sortOrder: 6,
    active: true
  },
  {
    id: 'oil-change',
    category: 'maintenance',
    zoneKey: 'maintenance',
    title: 'Oil & Filter Change',
    summary: 'Quick, honest oil and filter service performed carefully without dealership markup or upsell pressure.',
    includes: [
      'Drain old engine oil & replace drain crush washer',
      'Install fresh quality oil filter',
      'Refill to exact factory spec & check dipstick',
      'Quick under-hood visual leak & belt check'
    ],
    startingPrice: 50,
    priceLabel: 'Roughly ~$50',
    priceDisclaimer: 'Depends on job — conventional vs. full synthetic oil & filter capacity.',
    sortOrder: 7,
    active: true
  },
  {
    id: 'headlight-swap',
    category: 'maintenance',
    zoneKey: 'headlights',
    title: 'Headlight Bulb / Assembly Change',
    summary: 'Accessible headlight bulb replacements, turn signals, fog lights, or straightforward housing swaps done cleanly.',
    includes: [
      'Old bulb/housing removal & connector inspection',
      'Clean gloved installation of replacement bulb/unit',
      'Alignment & high/low beam function check'
    ],
    startingPrice: 30,
    priceLabel: 'Starting at $30',
    priceDisclaimer: 'Depends on job — labor starting price; parts quoted if needed.',
    sortOrder: 8,
    active: true
  },
  {
    id: 'fluid-service',
    category: 'maintenance',
    zoneKey: 'maintenance',
    title: 'Fluid Changes & Top-Offs',
    summary: 'Accessible fluid checks, drain-and-fills, and top-offs to keep daily drivers running smooth between major services.',
    includes: [
      'Coolant, brake, power steering & washer fluid check',
      'Accessible drain/refill or top-off as requested',
      'Cap, hose & reservoir visual inspection'
    ],
    startingPrice: 25,
    priceLabel: 'Starting at $25',
    priceDisclaimer: 'Depends on job — fluid type & capacity vary by vehicle.',
    sortOrder: 9,
    active: true
  },
  {
    id: 'basic-maintenance',
    category: 'maintenance',
    zoneKey: 'maintenance',
    title: 'Basic Accessible Auto Care',
    summary: 'Other practical light jobs — wiper blades, engine & cabin air filters, battery swaps, terminal cleaning, and minor trim fixes.',
    includes: [
      'Wiper blade & cabin/engine air filter swaps',
      '12V battery replacement & terminal corrosion clean',
      'Quick accessible clips, license bulbs & basic checks'
    ],
    startingPrice: 25,
    priceLabel: 'Starting at $25',
    priceDisclaimer: 'Depends on job — message vehicle year/make/model for quick quote.',
    sortOrder: 10,
    active: true
  }
];
