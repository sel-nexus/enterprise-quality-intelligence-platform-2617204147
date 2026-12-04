/** Supply illustrative records shared by the overview and workspace shell. */

/** @typedef {{id: string, role: string, access: string, focus: string}} Persona */
export const personas = [
  ['Executive Leadership', 'Executive', 'Enterprise quality'],
  ['Segment Leader', 'Segment Leader', 'Segment health'],
  ['VP Quality Engineering', 'QE Leader', 'Quality operations'],
  ['AVP Quality Engineering', 'QE Leader', 'Quality operations'],
  ['Director Quality Engineering', 'QE Leader', 'Quality operations'],
  ['Quality Engineering Manager', 'QE Manager', 'Quality operations'],
  ['Quality Engineer', 'Engineer', 'Testing and execution'],
  ['Automation Engineer', 'Engineer', 'Testing and execution'],
  ['SDET', 'Engineer', 'Testing and execution'],
  ['Developer', 'Engineer', 'Testing and execution'],
  ['Product Owner', 'Engineer', 'Delivery quality'],
  ['Scrum Master', 'Engineer', 'Delivery quality'],
  ['Release Manager', 'Release Manager', 'Release readiness'],
  ['Program Manager', 'QE Manager', 'Delivery quality'],
  ['Application Owner', 'Engineer', 'Application health'],
  ['Environment Manager', 'Engineer', 'Environment readiness'],
  ['Test Data Engineer', 'Engineer', 'Testing and execution'],
  ['Performance Engineer', 'Engineer', 'Testing and execution'],
  ['Security Engineer', 'Engineer', 'Testing and execution'],
  ['Accessibility Engineer', 'Engineer', 'Testing and execution'],
  ['Production Support', 'Engineer', 'Production stability'],
  ['Vendor Partner', 'Vendor', 'Assigned work'],
  ['Auditor', 'Auditor', 'Governance and evidence'],
  ['Platform Administrator', 'Administrator', 'Platform operations'],
  ['Read Only User', 'Read Only', 'Enterprise quality'],
].map(([role, access, focus]) => ({ id: role, role, access, focus }));

export const segments = [
  { name: 'Insurance', owner: 'Maya Patel', apps: 84, releases: 12, score: 84, readiness: 81, defects: 7, trend: '+2 pts' },
  { name: 'CenterWell', owner: 'Jordan Lee', apps: 62, releases: 9, score: 79, readiness: 76, defects: 5, trend: '+1 pt' },
  { name: 'Growth', owner: 'Avery Brooks', apps: 37, releases: 6, score: 73, readiness: 69, defects: 4, trend: '−3 pts' },
  { name: 'Corporate Functions', owner: 'Morgan Davis', apps: 45, releases: 4, score: 88, readiness: 86, defects: 1, trend: '+4 pts' },
  { name: 'Shared Tech', owner: 'Riley Chen', apps: 71, releases: 8, score: 82, readiness: 80, defects: 3, trend: '+2 pts' },
];

// Linked examples are a small illustrative subset, not the aggregate population.
export const segmentExamples = [
  { segment: 'Insurance', application: 'Claims Hub', release: 'Claims 24.4', environment: 'Production', productArea: 'Claims', risk: 'High', quality: 'At risk', ageDays: 5, testAsset: 'Claims regression suite', execution: 'Regression passed with warnings', governance: 'Evidence review required', automation: 78, stability: 96, highRiskApps: 4, compliance: 90, adoption: 75, ai: 61, history: [80, 82, 84] },
  { segment: 'CenterWell', application: 'Care Connect', release: 'Care 8.2', environment: 'QA', productArea: 'Care', risk: 'Medium', quality: 'Watch', ageDays: 18, testAsset: 'Care API suite', execution: 'API checks passed', governance: 'Evidence complete', automation: 72, stability: 95, highRiskApps: 3, compliance: 88, adoption: 71, ai: 64, history: [77, 78, 79] },
  { segment: 'Growth', application: 'Member Enrollment', release: 'Enrollment 5.1', environment: 'Pre-Prod', productArea: 'Enrollment', risk: 'High', quality: 'At risk', ageDays: 26, testAsset: 'Enrollment smoke suite', execution: 'Smoke checks blocked', governance: 'Approval outstanding', automation: 65, stability: 91, highRiskApps: 3, compliance: 83, adoption: 66, ai: 54, history: [78, 76, 73] },
  { segment: 'Corporate Functions', application: 'Workforce Portal', release: 'Workforce 3.6', environment: 'Production', productArea: 'Workforce', risk: 'Low', quality: 'Healthy', ageDays: 45, testAsset: 'Workforce accessibility suite', execution: 'Accessibility checks passed', governance: 'Evidence complete', automation: 84, stability: 98, highRiskApps: 0, compliance: 95, adoption: 81, ai: 70, history: [82, 84, 88] },
  { segment: 'Shared Tech', application: 'Identity Services', release: 'Identity 9.0', environment: 'QA', productArea: 'Platform', risk: 'Medium', quality: 'Watch', ageDays: 70, testAsset: 'Identity security suite', execution: 'Security checks passed', governance: 'Evidence complete', automation: 80, stability: 97, highRiskApps: 2, compliance: 92, adoption: 77, ai: 68, history: [78, 80, 82] },
];

// Each group lands on an implemented overview, not an unfinished workspace.
export const personaViews = {
  Executive: { path: 'enterprise', title: 'Enterprise quality', metrics: ['Enterprise Quality Score', 'Release Readiness Score', 'Application Health Score', 'EQE Compliance Score'] },
  'Segment Leader': { path: 'segment', title: 'Segment health', metrics: ['Segment Quality Score', 'Release Readiness Score', 'Open Critical Defects', 'Applications at Risk'] },
  'QE Leader': { path: 'quality-operations', title: 'Quality operations', metrics: ['EQE Compliance Score', 'Automation Maturity Score', 'Test Execution Pass Rate', 'Quality Gate Failures'] },
  'QE Manager': { path: 'quality-operations', title: 'Quality operations', metrics: ['EQE Compliance Score', 'Automation Maturity Score', 'Test Execution Pass Rate', 'Quality Gate Failures'] },
  Engineer: { path: 'testing', title: 'Testing and delivery', metrics: ['Test Execution Pass Rate', 'Automation Pass Rate', 'Open Critical Defects', 'Application Health Score'] },
  'Release Manager': { path: 'release', title: 'Release readiness', metrics: ['Release Readiness Score', 'Releases at Risk', 'Quality Gate Failures', 'Post Deployment Stability'] },
  Auditor: { path: 'governance', title: 'Governance and evidence', metrics: ['EQE Compliance Score', 'Quality Gate Failures', 'Release Readiness Score', 'Enterprise Quality Score'] },
  Vendor: { path: 'assigned-work', title: 'Assigned work', metrics: ['Test Execution Pass Rate', 'Release Readiness Score', 'Open Critical Defects', 'Application Health Score'] },
  Administrator: { path: 'platform', title: 'Platform operations', metrics: ['AI Adoption Score', 'EQE Compliance Score', 'Application Health Score', 'Enterprise Quality Score'] },
  'Read Only': { path: 'read-only', title: 'Enterprise quality', metrics: ['Enterprise Quality Score', 'Release Readiness Score', 'Application Health Score', 'EQE Compliance Score'] },
};

export const metrics = [
  { label: 'Enterprise Quality Score', value: '82', unit: '/ 100', change: '+2 pts', direction: 'good', note: 'vs. prior period' },
  { label: 'Release Readiness Score', value: '79', unit: '/ 100', change: '−1 pt', direction: 'bad', note: 'vs. prior period' },
  { label: 'Application Health Score', value: '86', unit: '/ 100', change: '+3 pts', direction: 'good', note: 'vs. prior period' },
  { label: 'EQE Compliance Score', value: '91%', change: '+2 pts', direction: 'good', note: 'vs. prior period' },
  { label: 'Segment Quality Score', value: '81', unit: '/ 100' },
  { label: 'Automation Maturity Score', value: '76', unit: '/ 100' },
  { label: 'Defect Escape Rate', value: '3.2%', change: '−0.4 pts', direction: 'good' },
  { label: 'Change Failure Rate', value: '5.1%', change: '+0.6 pts', direction: 'bad' },
  { label: 'Deployment Frequency', value: '42', unit: ' / month' },
  { label: 'Mean Time to Detect', value: '38', unit: ' min' },
  { label: 'Mean Time to Recover', value: '2.4', unit: ' hrs' },
  { label: 'Test Execution Pass Rate', value: '94%' },
  { label: 'Automation Pass Rate', value: '92%' },
  { label: 'AI Adoption Score', value: '68', unit: '/ 100' },
  { label: 'Post Deployment Stability', value: '96%' },
  { label: 'Open Critical Defects', value: '20' },
  { label: 'Releases at Risk', value: '4' },
  { label: 'Applications at Risk', value: '12' },
  { label: 'Quality Gate Failures', value: '6' },
];

export const recommendations = [
  { id: 'release', title: 'Review releases with readiness gaps', detail: 'Four upcoming releases have unresolved quality signals. Review evidence with release owners before deployment.', priority: 'Attention' },
  { id: 'growth', title: 'Investigate Growth quality trend', detail: 'The sample Growth segment score declined this period. Align on remediation and monitor open defects.', priority: 'Watch' },
  { id: 'automation', title: 'Prioritize automation opportunities', detail: 'Review recurring manual regression work with quality engineering leads.', priority: 'Opportunity' },
];

export const navGroups = [
  { label: 'Application Master', items: ['Applications', 'APIs & Services', 'Environments', 'Technologies & Frameworks', 'Dependencies', 'Ownership & Contacts'] },
  { label: 'HTH', items: ['HTH Home', 'Analytics', 'Application View', 'Triage', 'Executions Triage', 'My Assignments', 'AI In Testing', 'In-Sprint View', 'Test Cases', 'Bugs/Defects', 'Executions', 'Schedules', 'Unit Tests', 'Release Readiness', 'Configurations', 'Favorited Test Suites', 'HTH Docs & Support'] },
  { label: 'Demand Management', items: ['Demand Home', 'Demand Pipeline', 'Demand Intake', 'Demand Inventory', 'Portfolio Demand', 'Approvals', 'Reports & Analytics'] },
];
export const navOther = ['AI Agent Workforce', 'Enterprise Knowledge Graph', 'Test Data Management', 'Quality Intelligence', 'EQE Log', 'Governance & Compliance', 'Administration', 'Bookmarks', 'My Profile'];
