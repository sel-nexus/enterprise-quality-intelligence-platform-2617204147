"""Coordinate reads of fictional adoption reporting snapshots."""
from app.repositories.reporting import ReportingRepository
from app.schemas.reporting import AdoptionSnapshot, ReportingPage, ReportDefinition, ReportPage


# Every field and filter is explicitly chosen from existing fictional records.
REPORT_SPECS = [
    ('executive', 'Executive', 'applications', 'Application-level sample quality scores; no enterprise rollup.', [('_id', 'Application ID'), ('name', 'Application'), ('segment', 'Segment'), ('score', 'Sample quality score'), ('criticality', 'Criticality'), ('governance', 'Governance')], {'segment': 'segment'}),
    ('segment', 'Segment', 'applications', 'Applications within each segment; no segment score is calculated.', [('_id', 'Application ID'), ('segment', 'Segment'), ('name', 'Application'), ('owner', 'Owner'), ('score', 'Sample quality score')], {'segment': 'segment'}),
    ('application', 'Application', 'applications', 'Stored application inventory fields.', [('_id', 'Application ID'), ('name', 'Application'), ('segment', 'Segment'), ('owner', 'Owner'), ('lifecycle', 'Lifecycle'), ('criticality', 'Criticality'), ('score', 'Sample quality score')], {'segment': 'segment'}),
    ('release', 'Release', 'releases', 'Stored illustrative release readiness records.', [('_id', 'Release ID'), ('name', 'Release'), ('application', 'Application'), ('segment', 'Segment'), ('releaseDate', 'Release date'), ('readinessScore', 'Sample readiness'), ('recommendation', 'Recommendation')], {'segment': 'segment', 'applicationId': 'applicationId'}),
    ('test-repository', 'Test Repository', 'test_assets', 'Stored test assets, including manual and automated cases.', [('_id', 'Test ID'), ('name', 'Test'), ('applicationId', 'Application ID'), ('type', 'Type'), ('automation', 'Automation'), ('status', 'Status'), ('owner', 'Owner')], {'applicationId': 'applicationId', 'automation': 'automation'}),
    ('execution', 'Execution', 'test_executions', 'Stored execution records; no pass rate is calculated.', [('_id', 'Execution ID'), ('applicationId', 'Application ID'), ('suiteId', 'Suite ID'), ('status', 'Status'), ('environment', 'Environment'), ('date', 'Date'), ('duration', 'Duration')], {'applicationId': 'applicationId', 'status': 'status'}),
    ('automation', 'Automation', 'test_assets', 'Test asset automation status, not automation ROI or coverage.', [('_id', 'Test ID'), ('name', 'Test'), ('applicationId', 'Application ID'), ('automation', 'Automation'), ('type', 'Type'), ('status', 'Status')], {'applicationId': 'applicationId', 'automation': 'automation'}),
    ('defect', 'Defect', 'releases', 'Release-level stored defect counts and references; no standalone defect inventory is available.', [('_id', 'Release ID'), ('name', 'Release'), ('application', 'Application'), ('segment', 'Segment'), ('openDefects', 'Open defects'), ('criticalDefects', 'Critical defects'), ('defects', 'Defect references')], {'segment': 'segment', 'applicationId': 'applicationId'}),
    ('governance', 'Governance', 'governance_procedures', 'Stored procedure review records, not calculated compliance.', [('_id', 'Procedure ID'), ('name', 'Procedure'), ('applicationId', 'Application ID'), ('segment', 'Segment'), ('releaseId', 'Release ID'), ('status', 'Status'), ('owner', 'Owner')], {'segment': 'segment', 'applicationId': 'applicationId'}),
    ('post-deployment', 'Post Deployment', 'releases', 'Stored release outcome examples; not live production telemetry.', [('_id', 'Release ID'), ('name', 'Release'), ('application', 'Application'), ('segment', 'Segment'), ('postDeployment.deploymentStatus', 'Deployment status'), ('postDeployment.productionHealth', 'Production health'), ('postDeployment.incidents', 'Incidents'), ('postDeployment.escapedDefects', 'Escaped defects')], {'segment': 'segment', 'applicationId': 'applicationId'}),
    ('adoption', 'Adoption', 'adoption_snapshots', 'Fictional application-level usage and value measures, not measured outcomes.', [('_id', 'Snapshot ID'), ('application', 'Application'), ('applicationId', 'Application ID'), ('segment', 'Segment'), ('period', 'Period'), ('measures', 'Sample measures'), ('source', 'Source')], {'segment': 'segment', 'applicationId': 'applicationId'}),
    ('ai-impact', 'AI Impact', 'adoption_snapshots', 'Fictional AI-related sample measures, not AI predictions or measured outcomes.', [('_id', 'Snapshot ID'), ('application', 'Application'), ('applicationId', 'Application ID'), ('segment', 'Segment'), ('period', 'Period'), ('measures', 'AI sample measures'), ('source', 'Source')], {'segment': 'segment', 'applicationId': 'applicationId'}),
    ('demand', 'Demand and Capacity', 'demand', 'Stored demand requests; capacity snapshots are available in the alternate view.', [('_id', 'Demand ID'), ('initiative', 'Initiative'), ('applicationId', 'Application ID'), ('segment', 'Segment'), ('status', 'Status'), ('estimatedFte', 'Estimated FTE'), ('committedFte', 'Committed FTE'), ('risk', 'Risk')], {'segment': 'segment', 'applicationId': 'applicationId', 'status': 'status'}),
    ('capacity', 'Capacity snapshots', 'capacity_snapshots', 'Fictional capacity forecasts; Workday and Fieldglass are not connected.', [('_id', 'Snapshot ID'), ('month', 'Month'), ('portfolio', 'Portfolio'), ('squad', 'Squad'), ('skill', 'Skill'), ('availableFte', 'Available FTE'), ('committedFte', 'Committed FTE'), ('forecastDemandFte', 'Forecast demand FTE'), ('source', 'Source')], {'segment': 'portfolio'}),
]

FILTER_LABELS = {'segment': 'Segment', 'applicationId': 'Application ID', 'automation': 'Automation', 'status': 'Status'}
REPORTS = {}
for key, name, collection, description, fields, filters in REPORT_SPECS:
    definition = ReportDefinition(key=key, name=name, description=description,
        columns=[{'key': 'id' if field == '_id' else field, 'label': label} for field, label in fields],
        filters=[{'key': field, 'label': FILTER_LABELS[field]} for field in filters])
    REPORTS[key] = (definition, collection, fields, filters)


class ReportingService:
    """Expose stored values without inventing aggregation formulas."""

    def __init__(self, repository: ReportingRepository) -> None:
        """Bind the snapshot repository."""
        self.repository = repository

    async def report(self, key: str, filters: dict[str, str], limit: int, offset: int) -> ReportPage:
        """Read a defined report without exposing arbitrary collections or fields."""
        definition, collection, fields, allowed = REPORTS[key]
        query = {allowed[name]: value for name, value in filters.items() if value}
        rows, total = await self.repository.report(collection, query, [field for field, _ in fields if field != '_id'], limit, offset)
        items = []
        for row in rows:
            item = {}
            for field, _ in fields:
                value = row
                for part in field.split('.'):
                    value = value.get(part) if isinstance(value, dict) else None
                if field == 'measures' and key == 'ai-impact' and isinstance(value, list):
                    value = [measure for measure in value if measure.get('label', '').startswith('AI ')]
                item['id' if field == '_id' else field] = str(value) if field == '_id' else value
            items.append(item)
        return ReportPage(report=definition, items=items, total=total, limit=limit, offset=offset)

    async def list(self, application_id: str | None, segment: str | None, limit: int, offset: int) -> ReportingPage:
        """Filter snapshots by exact application and segment when supplied."""
        filters = {}
        if application_id:
            filters['applicationId'] = application_id
        if segment:
            filters['segment'] = segment
        rows, total = await self.repository.list(filters, limit, offset)
        return ReportingPage(items=[AdoptionSnapshot(id=str(row['_id']), **{k: v for k, v in row.items() if k != '_id'}) for row in rows], total=total, limit=limit, offset=offset)
