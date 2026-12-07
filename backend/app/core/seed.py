"""Seed fictional applications that match the linked local examples."""
from datetime import date, timedelta
from pymongo import UpdateOne
from pymongo.asynchronous.database import AsyncDatabase
from app.core.seed_in_sprint import seed_in_sprint

EXAMPLES = [
    ("Claims Hub", "Insurance", "Maya Patel", "Claims", "Production", "High", 84, "Java, Azure", "Production", "Claims 24.4", "Evidence review required"),
    ("Care Connect", "CenterWell", "Jordan Lee", "Care", "Production", "Medium", 79, "React, Node", "QA", "Care 8.2", "Evidence complete"),
    ("Member Enrollment", "Growth", "Avery Brooks", "Enrollment", "Pre-Prod", "High", 68, "Java, Kafka", "Pre-Prod", "Enrollment 5.1", "Approval outstanding"),
    ("Workforce Portal", "Corporate Functions", "Morgan Davis", "Workforce", "Production", "Low", 88, ".NET, Azure", "Production", "Workforce 3.6", "Evidence complete"),
    ("Identity Services", "Shared Tech", "Riley Chen", "Platform", "Production", "Medium", 82, "Python, OAuth", "QA", "Identity 9.0", "Evidence complete"),
]

GATE_NAMES = [
    'Test Planning Complete', 'Test Repository Coverage Met', 'Manual Testing Complete',
    'Automation Execution Complete', 'Regression Testing Complete', 'Unit Test Coverage Met',
    'Code Quality Passed', 'Security Scan Passed', 'Performance Testing Complete',
    'Accessibility Testing Complete', 'Defect Threshold Met', 'Environment Readiness Confirmed',
    'Test Data Readiness Confirmed', 'Required Evidence Attached', 'Required Approvals Completed',
    'Post Deployment Monitoring Enabled',
]


async def seed_database(db: AsyncDatabase) -> None:
    """Insert fictional examples without overwriting existing records."""
    for index, (name, segment, owner, capability, lifecycle, criticality, score, technology, environment, release, governance) in enumerate(EXAMPLES):
        app_id = f"APP-{101 + index}"
        doc = {"_id": app_id, "name": name, "name_key": name.casefold(), "segment": segment, "owner": owner, "capability": capability, "lifecycle": lifecycle, "criticality": criticality, "score": score, "technology": technology, "environment": environment, "release": release, "governance": governance, "updated": "2025-05-12", "description": f"{capability} delivery and quality services."}
        await db["applications"].update_one({"_id": app_id}, {"$setOnInsert": doc}, upsert=True)
        suite_id = f"SUITE-{201 + index}"
        suite_names = ["Claims regression suite", "Care API suite", "Enrollment smoke suite", "Workforce accessibility suite", "Identity security suite"]
        suite = {"_id": suite_id, "applicationId": app_id, "name": suite_names[index], "owner": owner, "frequency": "Weekly", "environment": environment, "approval": "Approved", "data": "Masked sample data", "release": release}
        await db["test_suites"].update_one({"_id": suite_id}, {"$setOnInsert": suite}, upsert=True)
        for item, suffix in enumerate(["core journey", "boundary validation", "error handling", "access check"]):
            test_id = f"TC-{1000 + index * 4 + item}"
            test_name = f"{capability} {suffix}"
            asset = {"_id": test_id, "name": test_name, "name_key": test_name.casefold(), "applicationId": app_id, "suiteId": suite_id, "type": ["Regression", "Functional", "Negative", "Security"][item], "automation": "Automated" if item < 2 else "Manual", "owner": owner, "priority": "High" if item == 0 else "Medium", "status": "Active", "approval": "Approved", "requirement": f"STORY-{310 + index * 4 + item}"}
            await db["test_assets"].update_one({"_id": test_id}, {"$setOnInsert": asset}, upsert=True)
        execution_id = f"EX-{501 + index}"
        execution = {"_id": execution_id, "suiteId": suite_id, "applicationId": app_id, "status": ["Passed", "Passed", "Blocked", "Passed", "Failed"][index], "environment": environment, "date": f"2025-05-{12 - index:02d}", "duration": f"{14 + index * 3} min", "trigger": "Scheduled" if index % 2 else "Pipeline", "build": f"#{184 - index}", "executor": owner, "failure": "Environment unavailable" if index == 2 else "Access check failed" if index == 4 else "None recorded"}
        await db["test_executions"].update_one({"_id": execution_id}, {"$setOnInsert": execution}, upsert=True)
        gate_states = ['Pass'] * 16
        if index == 0:
            gate_states[13] = 'Warning'
        elif index == 1:
            gate_states[13] = 'Fail'
        elif index == 2:
            gate_states[11], gate_states[14] = 'Fail', 'Warning'
        elif index == 4:
            gate_states[7] = 'Fail'
        if index == 3:
            gate_states[8] = 'Not Applicable'
        gates = [{'id': f'GATE-{number:02d}', 'name': gate, 'status': gate_states[number - 1],
                  'evidence': f'Sample evidence reference EV-{index + 1}-{number:02d}'}
                 for number, gate in enumerate(GATE_NAMES, 1)]
        record = {
            '_id': f'REL-{301 + index}', 'name': release, 'applicationId': app_id,
            'application': name, 'segment': segment, 'releaseDate': f'2025-06-{10 + index:02d}',
            'releaseOwner': owner, 'qeOwner': owner, 'readinessScore': score,
            'businessScore': score, 'technicalScore': score, 'qualityScore': score, 'operationalScore': score,
            'deploymentConfidence': 'Illustrative', 'riskRating': ['High', 'Medium', 'High', 'Low', 'Medium'][index],
            'gateStatus': ['Warning', 'Fail', 'Fail', 'Pass', 'Fail'][index],
            'openDefects': [3, 1, 5, 0, 2][index], 'criticalDefects': [0, 0, 1, 0, 0][index],
            'testCompletion': [92, 100, 72, 100, 90][index], 'automationExecution': [88, 96, 70, 100, 85][index],
            'regressionStatus': execution['status'], 'securityStatus': gate_states[7],
            'performanceStatus': gate_states[8], 'accessibilityStatus': gate_states[9],
            'requiredApprovals': 'Release manager and QE owner',
            'recommendation': ['Ready with Risk', 'Not Ready', 'Blocked', 'Ready', 'Waiver Required'][index],
            'reviewStatus': 'Pending', 'gates': gates, 'history': [],
            'stories': [f'STORY-{310 + index * 4}'], 'features': [f'{capability} release scope'],
            'defects': [f'DEF-{401 + index}'] if index != 3 else [],
            'testCases': [f'TC-{1000 + index * 4 + item}' for item in range(4)],
            'suiteId': suite_id, 'executionId': execution_id,
            'manualResults': 'Illustrative review recorded', 'automatedResults': execution['status'],
            'unitResults': 'Sample unit results', 'codeCoverage': 'Sample reference only',
            'codeQuality': 'Sample SonarQube reference', 'securityScan': 'Sample Checkmarx reference',
            'architectureScan': 'Sample CAST reference', 'pipelineStatus': 'Sample pipeline reference',
            'deploymentStatus': 'Deployed' if index in (1, 3) else 'Planned',
            'environmentReadiness': gate_states[11], 'testDataReadiness': gate_states[12],
            'evidence': [f'EV-{index + 1}-14: sample evidence register'],
            'riskSummary': 'Illustrative owner assessment; not AI-generated.',
            'postDeployment': {
                'deploymentDate': f'2025-05-{12 - index:02d}' if index in (1, 3) else 'Not deployed',
                'deploymentStatus': 'Deployed' if index in (1, 3) else 'Planned',
                'productionHealth': 'Stable' if index in (1, 3) else 'Not observed',
                'incidents': 'None recorded', 'escapedDefects': 0, 'changeFailure': 'No', 'rollback': 'No',
                'customerImpact': 'None recorded', 'mttd': 'Not measured', 'mttr': 'Not measured',
                'errorRate': 'Not measured', 'availability': 'Not measured', 'performanceDegradation': 'Not observed',
                'syntheticMonitoring': 'Sample only', 'observabilityAlerts': 'None recorded',
                'validationStatus': 'Sample validation complete' if index in (1, 3) else 'Not performed',
                'lessonsLearned': 'Review evidence before next release', 'feedback': 'Review regression coverage',
            },
        }
        await db['releases'].update_one({'_id': record['_id']}, {'$setOnInsert': record}, upsert=True)
        # These are fictional individual records, not a reconciliation of release summary counts.
        if index != 3:
            defect = {'_id': f'DEF-{401 + index}', 'title': [
                'Claim adjustment rounding mismatch', 'Referral confirmation delayed',
                'Eligibility response missing field', '', 'Access check rejects valid role'][index],
                'applicationId': app_id, 'releaseId': record['_id'], 'executionId': execution_id if index == 4 else None,
                'status': ['Open', 'In Review', 'Open', '', 'Open'][index],
                'severity': ['Medium', 'Low', 'Critical', '', 'High'][index], 'owner': owner,
                'description': 'Fictional defect recorded for demonstration; not synchronized with a tracker.'}
            await db['defects'].update_one({'_id': defect['_id']}, {'$setOnInsert': defect}, upsert=True)
        unit = {'_id': f'UNIT-{601 + index}', 'name': f'{capability} validation unit test',
                'applicationId': app_id, 'releaseId': record['_id'], 'executionId': execution_id,
                'status': ['Passed', 'Passed', 'Blocked', 'Passed', 'Failed'][index],
                'framework': ['JUnit', 'Jest', 'JUnit', 'xUnit', 'pytest'][index],
                'durationMs': [128, 74, 0, 96, 211][index], 'date': execution['date'],
                'details': ['Expected adjustment returned', 'Referral validated', 'Environment unavailable',
                            'Roster validation passed', 'Expected role was rejected'][index],
                'source': 'Fictional sample; not a live test run or measured coverage.'}
        await db['unit_results'].update_one({'_id': unit['_id']}, {'$setOnInsert': unit}, upsert=True)
        procedure = {'_id': f'PROC-{index + 1:02d}', 'name': f'{capability} release evidence review',
                     'description': 'Review the sample evidence before a release decision.',
                     'applicationId': app_id, 'releaseId': record['_id'], 'segment': segment,
                     'applicability': 'Production releases', 'requiredEvidence': 'Test results and review record',
                     'requiredApproval': 'QE owner and release manager', 'testTypes': 'Regression, security',
                     'releaseTypes': 'Production', 'complianceRule': 'Evidence and approvals reviewed',
                     'status': ['Evidence review required', 'Evidence review required', 'Approval outstanding', 'Compliant', 'Exception'][index],
                     'owner': owner, 'lastUpdated': '2025-05-12',
                     'auditHistory': ['2025-05-12: fictional procedure review recorded']}
        await db['governance_procedures'].update_one({'_id': procedure['_id']}, {'$setOnInsert': procedure}, upsert=True)
        today = date.today()
        demand = {
            '_id': f'DEM-{101 + index}', 'initiative': [
                'Claims automation expansion', 'Care data readiness', 'Enrollment onboarding',
                'Workforce reporting', 'Identity integration'][index],
            'requestType': ['Test Automation Request', 'Test Data Request', 'New Application Onboarding', 'Reporting Request', 'Integration Request'][index],
            'requestor': owner, 'segment': segment, 'portfolio': segment,
            'applicationId': app_id, 'application': name, 'priority': ['High', 'Medium', 'High', 'Low', 'Medium'][index],
            'risk': ['High', 'Medium', 'High', 'Low', 'Medium'][index],
            'requestedDate': (today - timedelta(days=15 + index)).isoformat(),
            'goLiveDate': (today + timedelta(days=30 + index * 12)).isoformat(),
            'owner': owner, 'squad': f'{capability} quality', 'estimatedFte': [8, 5, 9, 3, 6][index],
            'committedFte': [3, 0, 4, 3, 0][index], 'expectedValue': 'Improve delivery quality',
            'approvalStatus': ['Approved', 'Pending', 'Approved', 'Approved', 'Pending'][index],
            'status': ['Approved', 'In Review', 'Approved', 'In Progress', 'New'][index],
            'dependencies': 'Delivery team and environment', 'skills': ['Automation', 'Test data', 'QE', 'Reporting', 'API'][index],
            'environment': environment, 'testData': 'Masked sample data', 'notes': 'Fictional sample intake',
            'attachments': 'Sample reference only',
            'riskReason': ['Capacity shortage', 'Skilled resources', 'Environment readiness', '', 'Multiple dependencies'][index],
            'createdAt': f'{(today - timedelta(days=15 + index)).isoformat()}T12:00:00+00:00',
            'history': [{'type': 'Intake', 'actor': owner, 'reason': 'Fictional seed', 'at': f'{today.isoformat()}T12:00:00+00:00'}],
        }
        await db['demand'].update_one({'_id': demand['_id']}, {'$setOnInsert': demand}, upsert=True)
        for step in range(12):
            absolute_month = today.year * 12 + today.month - 1 + step
            month = f'{absolute_month // 12:04d}-{absolute_month % 12 + 1:02d}'
            snapshot = {'_id': f'CAP-{month}-{index}', 'month': month, 'portfolio': segment,
                        'squad': f'{capability} quality', 'skill': demand['skills'],
                        'availableFte': [7, 6, 6, 4, 5][index],
                        'committedFte': demand['committedFte'],
                        'forecastDemandFte': demand['estimatedFte'] + step % 3,
                        'confidenceLowFte': max(0, demand['estimatedFte'] + step % 3 - 1),
                        'confidenceHighFte': demand['estimatedFte'] + step % 3 + 1,
                        'source': 'Fictional snapshot; Workday and Fieldglass are not connected'}
            await db['capacity_snapshots'].update_one({'_id': snapshot['_id']}, {'$setOnInsert': snapshot}, upsert=True)
    await seed_in_sprint(db)
    await seed_inventory_history(db)
    await seed_execution_results(db)
    await seed_application_master(db)
    await seed_platform(db)
    await seed_eqe_log(db)
    await seed_adoption(db)
    await seed_environments(db)
    await seed_profiles(db)
    await seed_admin_settings(db)
    schedule = {"_id": "SCH-1", "name": "Claims weekly regression", "applicationId": "APP-101", "suiteId": "SUITE-201", "environment": "QA", "frequency": "Weekly", "time": "08:00", "timezone": "America/New_York", "status": "Active", "owner": "Maya Patel"}
    if not await db["seed_deletions"].find_one({"_id": "SCH-1"}):
        await db["schedules"].update_one({"_id": "SCH-1"}, {"$setOnInsert": schedule}, upsert=True)


async def seed_admin_settings(db: AsyncDatabase) -> None:
    """Insert configurable demo settings without resetting saved values."""
    defaults = [
        ('segment', 'Segment Configuration', 'Available segments', 'Insurance, CenterWell, Growth, Corporate Functions, Shared Tech'),
        ('application', 'Application Configuration', 'Default application lifecycle', 'Production'),
        ('test-type', 'Test Type Configuration', 'Supported test types', 'Functional, Regression, API, Security, Performance, Accessibility'),
        ('quality-gate', 'Quality Gate Configuration', 'Evidence threshold', 'Required evidence and approval'),
        ('governance', 'Governance Rule Configuration', 'Review rule', 'Human review required'),
        ('notification', 'Notification Configuration', 'Notification channels', 'In-app only'),
        ('scheduler', 'Scheduler Configuration', 'Default schedule', 'Weekly at 08:00 UTC'),
        ('integration', 'Integration Configuration', 'Connection mode', 'Simulated; no external connections'),
        ('reference', 'Reference Data Management', 'Environment types', 'QA, Pre-Prod, Production'),
        ('feature-flag', 'Feature Flag Management', 'Quality insights preview', 'Illustrative insights'),
    ]
    roles = [('Administrator', 'View, Create, Edit, Delete, Approve, Waive, Export, Configure, Execute, Administer'),
             ('Executive', 'View, Export'), ('Segment Leader', 'View, Export'),
             ('QE Leader', 'View, Create, Edit, Approve, Export'), ('QE Manager', 'View, Create, Edit, Execute'),
             ('Engineer', 'View, Create, Edit, Execute'), ('Release Manager', 'View, Approve, Waive, Export'),
             ('Auditor', 'View, Export'), ('Vendor', 'View'), ('Read Only', 'View')]
    defaults += [(f'role-{index}', 'Role & permissions', role, permissions) for index, (role, permissions) in enumerate(roles, 1)]
    for identifier, category, name, value in defaults:
        doc = {'_id': identifier, 'category': category, 'name': name, 'value': value, 'enabled': True, 'history': []}
        await db.platform_settings.update_one({'_id': identifier}, {'$setOnInsert': doc}, upsert=True)


async def seed_application_master(db: AsyncDatabase) -> None:
    """Add fictional catalog records only when their application references exist."""
    services = [
        ('Claims intake API', 'API', 'Accepts simulated claim submissions.'),
        ('Care coordination service', 'Service', 'Coordinates fictional care referrals.'),
        ('Enrollment eligibility API', 'API', 'Checks sample enrollment eligibility.'),
        ('Workforce roster service', 'Service', 'Provides a fictional workforce roster.'),
        ('Identity token service', 'Service', 'Issues simulated identity tokens.'),
    ]
    roles = ['Business Owner', 'Technology Owner', 'QE Owner']
    contacts = [
        ['Maya Patel', 'Nora Flores', 'Alex Kim'],
        ['Jordan Lee', 'Samir Singh', 'Taylor Reed'],
        ['Avery Brooks', 'Jamie Cruz', 'Elliot Park'],
        ['Morgan Davis', 'Drew Bell', 'Robin Grant'],
        ['Riley Chen', 'Chris Lane', 'Jules Stone'],
    ]
    for index, (name, category, description) in enumerate(services):
        app_id = f'APP-{101 + index}'
        target_id = f'APP-{101 + (index + 1) % len(services)}'
        if not await db['applications'].find_one({'_id': app_id}):
            continue
        records = [{'_id': f'SVC-{index + 1:02d}', 'kind': 'apis', 'applicationId': app_id,
                    'name': name, 'category': category, 'description': description}]
        if await db['applications'].find_one({'_id': target_id}):
            records.append({'_id': f'DEP-{index + 1:02d}', 'kind': 'dependencies', 'applicationId': app_id,
                            'targetApplicationId': target_id, 'name': 'Delivery dependency',
                            'category': 'Upstream application', 'description': 'Fictional dependency for shared delivery context.'})
        for role_index, role in enumerate(roles):
            person = contacts[index][role_index]
            records.append({'_id': f'CONTACT-{index + 1:02d}-{role_index + 1}', 'kind': 'ownership',
                            'applicationId': app_id, 'name': person, 'category': role,
                            'email': f'{person.lower().replace(" ", ".")}@example.com',
                            'description': 'Fictional demonstration contact; not a live directory.'})
        for record in records:
            await db['application_master_records'].update_one({'_id': record['_id']}, {'$setOnInsert': record}, upsert=True)


async def seed_profiles(db: AsyncDatabase) -> None:
    """Insert one fictional profile per selectable persona without resetting preferences."""
    roles = [
        ('Executive Leadership', 'Executive', 'Enterprise quality'),
        ('Segment Leader', 'Segment Leader', 'Segment health'),
        ('VP Quality Engineering', 'QE Leader', 'Quality operations'),
        ('AVP Quality Engineering', 'QE Leader', 'Quality operations'),
        ('Director Quality Engineering', 'QE Leader', 'Quality operations'),
        ('Quality Engineering Manager', 'QE Manager', 'Quality operations'),
        ('Quality Engineer', 'Engineer', 'Testing and execution'),
        ('Automation Engineer', 'Engineer', 'Testing and execution'),
        ('SDET', 'Engineer', 'Testing and execution'),
        ('Developer', 'Engineer', 'Testing and execution'),
        ('Product Owner', 'Engineer', 'Delivery quality'),
        ('Scrum Master', 'Engineer', 'Delivery quality'),
        ('Release Manager', 'Release Manager', 'Release readiness'),
        ('Program Manager', 'QE Manager', 'Delivery quality'),
        ('Application Owner', 'Engineer', 'Application health'),
        ('Environment Manager', 'Engineer', 'Environment readiness'),
        ('Test Data Engineer', 'Engineer', 'Testing and execution'),
        ('Performance Engineer', 'Engineer', 'Testing and execution'),
        ('Security Engineer', 'Engineer', 'Testing and execution'),
        ('Accessibility Engineer', 'Engineer', 'Testing and execution'),
        ('Production Support', 'Engineer', 'Production stability'),
        ('Vendor Partner', 'Vendor', 'Assigned work'),
        ('Auditor', 'Auditor', 'Governance and evidence'),
        ('Platform Administrator', 'Administrator', 'Platform operations'),
        ('Read Only User', 'Read Only', 'Enterprise quality'),
    ]
    names = ['Maya Patel', 'Jordan Lee', 'Avery Brooks', 'Morgan Davis', 'Riley Chen']
    segments = ['Insurance', 'CenterWell', 'Growth', 'Corporate Functions', 'Shared Tech']
    for index, (role, access, focus) in enumerate(roles):
        doc = {'_id': role, 'name': names[index % 5], 'email': f'demo{index + 1:02d}@example.com',
               'role': role, 'access': access, 'focus': focus, 'segment': segments[index % 5],
               'preferences': {'savedFilters': [], 'favoriteApplications': [f'APP-{101 + index % 5}'],
                               'favoriteSegments': [segments[index % 5]], 'notifications': 'in-app',
                               'dashboard': 'standard', 'assistant': 'show', 'landingPage': 'persona'}}
        await db['profiles'].update_one({'_id': role}, {'$setOnInsert': doc}, upsert=True)
        user = {'_id': f'USER-{index + 2:02d}', 'name': doc['name'], 'email': doc['email'],
                'role': role, 'segment': doc['segment'], 'applicationAccess': EXAMPLES[index % 5][0],
                'permissionLevel': access, 'status': 'Active' if index % 5 else 'Inactive',
                'lastLogin': 'Not authenticated', 'authenticationSource': 'None (demo)',
                'manager': 'Not recorded', 'vendor': role == 'Vendor Partner', 'accessReviewDate': '2025-05-12'}
        await db['platform_users'].update_one({'_id': user['_id']}, {'$setOnInsert': user}, upsert=True)


async def seed_environments(db: AsyncDatabase) -> None:
    """Insert linked fictional environment records without overwriting changes."""
    for index, (name, segment, owner, capability, _, _, _, _, environment, release, _) in enumerate(EXAMPLES):
        ready = index != 2
        record = {'_id': f'ENV-{index + 1:03d}', 'name': f'{name} {environment}', 'type': environment,
                  'applicationId': f'APP-{101 + index}', 'application': name, 'segment': segment, 'owner': owner,
                  'availability': 'Available' if ready else 'Unavailable', 'health': 'Healthy' if ready else 'Down',
                  'currentRelease': release, 'releaseId': f'REL-{301 + index}', 'activeUsers': index + 2,
                  'maintenanceWindow': 'Sunday 02:00–04:00 UTC (sample)', 'lastRefreshDate': '2025-05-01',
                  'dataRefreshStatus': 'Ready' if ready else 'Pending', 'dependencies': f'{capability} sample services',
                  'capacity': 'Shared test capacity (illustrative)', 'monitoringLink': None,
                  'incidentHistory': ['Fictional environment outage under review'] if not ready else ['No sample incidents recorded'],
                  'readiness': 'Ready' if ready else 'Not Ready', 'history': [], 'reservations': []}
        await db['environments'].update_one({'_id': record['_id']}, {'$setOnInsert': record}, upsert=True)


async def seed_adoption(db: AsyncDatabase) -> None:
    """Insert illustrative application-level measures without overwriting history."""
    labels = ['Active Users', 'Segment Adoption', 'Application Adoption', 'Feature Usage',
              'Test Repository Usage', 'Execution Volume', 'Automation Growth', 'AI Copilot Usage',
              'AI Generated Tests', 'AI Generated Automation', 'AI Recommendation Adoption',
              'Reduction in Manual Effort', 'Testing Cycle Time Improvement', 'Release Certification Time',
              'Defect Reduction', 'Production Incident Reduction', 'Cost Avoidance', 'Productivity Gain',
              'Business Value Delivered']
    for index, (name, segment, *_rest) in enumerate(EXAMPLES):
        values = [f'{124 - index * 13} users', f'{75 - index * 3}%', f'{68 + index * 2}%',
                  f'{240 - index * 17} sessions', f'{80 - index * 4} visits', f'{130 - index * 11} runs',
                  f'{12 + index}%', f'{43 - index * 4} sessions', f'{18 - index * 2} tests',
                  f'{9 - index} assets', f'{55 + index * 2}%', f'{14 + index} hours',
                  f'{8 + index}%', f'{3 + index} days', f'{6 + index}%', f'{4 + index}%',
                  f'${12000 - index * 1100:,}', f'{10 + index}%', 'Illustrative benefit only']
        doc = {'_id': f'ADOPT-{index + 1:02d}', 'applicationId': f'APP-{101 + index}',
               'application': name, 'segment': segment, 'period': 'May 2025',
               'source': 'Fictional sample values; not measured outcomes or AI predictions.',
               'measures': [{'label': label, 'value': value} for label, value in zip(labels, values)]}
        await db['adoption_snapshots'].update_one({'_id': doc['_id']}, {'$setOnInsert': doc}, upsert=True)


async def seed_eqe_log(db: AsyncDatabase) -> None:
    """Insert illustrative events referencing the seeded local portfolio."""
    examples = [
        ('Deployments', 'Automation', 'Care release deployed', 1, 'Deployed'),
        ('Executions', 'Execution', 'Claims regression completed', 0, 'Passed'),
        ('Environments', 'Test Data', 'Enrollment sample data refresh completed', 2, 'Ready'),
        ('Alerts', 'Execution', 'Identity access check failed', 4, 'Failed'),
        ('Governance', 'Governance', 'Claims evidence review required', 0, 'Review required'),
        ('Environments', 'Service Virtualization', 'Care service simulation available', 1, 'Available'),
        ('Deployments', 'Governance', 'Workforce release deployed', 3, 'Deployed'),
        ('Executions', 'Automation', 'Care API suite completed', 1, 'Passed'),
        ('Alerts', 'Test Data', 'Enrollment environment unavailable', 2, 'Blocked'),
        ('Governance', 'Governance', 'Enrollment approval outstanding', 2, 'Pending'),
        ('Environments', 'Service Virtualization', 'Identity service simulation reviewed', 4, 'Available'),
        ('Executions', 'Execution', 'Workforce accessibility suite completed', 3, 'Passed'),
        ('Alerts', 'Automation', 'Enrollment smoke run blocked', 2, 'Blocked'),
        ('Deployments', 'Automation', 'Claims deployment planned', 0, 'Planned'),
        ('Governance', 'Test Data', 'Care sample data reviewed', 1, 'Reviewed'),
    ]
    for number, (view, category, summary, index, status) in enumerate(examples):
        name, segment, _, _, _, _, _, _, environment, _, _ = EXAMPLES[index]
        event = {'_id': f'EQE-{number + 1:03d}', 'view': view, 'category': category,
                 'timestamp': f'2025-05-{12 - number // 3:02d}T{15 - number % 3:02d}:00:00Z',
                 'summary': summary, 'applicationId': f'APP-{101 + index}', 'application': name,
                 'segment': segment, 'environment': environment, 'status': status,
                 'executionId': f'EX-{501 + index}' if view in ('Executions', 'Alerts') else None,
                 'releaseId': f'REL-{301 + index}' if view == 'Deployments' else None,
                 'procedureId': f'PROC-{index + 1:02d}' if view == 'Governance' else None}
        await db['eqe_events'].update_one({'_id': event['_id']}, {'$setOnInsert': event}, upsert=True)


async def seed_inventory_history(db: AsyncDatabase) -> None:
    """Add a linked portfolio and execution history using insert-only upserts."""
    domains = ['Benefits', 'Provider', 'Pharmacy', 'Billing', 'Eligibility', 'Referral',
               'Wellness', 'Payment', 'Coverage', 'Analytics', 'Contact', 'Credentialing', 'Appeals']
    products = ['Relay', 'Workbench', 'Exchange', 'Registry', 'Insights', 'Coordinator',
                'Operations', 'Service', 'Dashboard', 'Console', 'Navigator', 'Pipeline',
                'Manager', 'Workspace', 'Monitor']
    owners = ['Quinn Rivera', 'Cameron Wells', 'Sasha Monroe', 'Taylor Nash', 'Devon Price',
              'Parker Bell', 'Reese Morgan', 'Emery Blake', 'Casey Sutton', 'Ari Bennett']
    segments = ['Insurance', 'CenterWell', 'Growth', 'Corporate Functions', 'Shared Tech']
    checks = ['core journey', 'boundary validation', 'error recovery', 'access control',
              'data reconciliation', 'integration contract']
    kinds = ['Regression', 'Functional', 'Negative', 'Security', 'Functional', 'API']
    operations = {name: [] for name in ('applications', 'test_suites', 'test_assets', 'test_executions')}
    for index in range(195):
        domain, product = domains[index // len(products)], products[index % len(products)]
        name = f'{domain} {product}'
        app_id, suite_id = f'APP-{1000 + index}', f'SUITE-{1000 + index}'
        owner = owners[(index * 7 + index // 10) % len(owners)]
        environment = ['QA', 'Pre-Prod', 'Production'][index % 3]
        release = f'{domain} {2 + index % 8}.{index % 10}'
        app = {'_id': app_id, 'name': name, 'name_key': name.casefold(),
               'segment': segments[(index + index // 13) % len(segments)], 'owner': owner,
               'capability': domain, 'lifecycle': ['Production', 'UAT', 'Pre-Prod', 'Retiring'][index % 4],
               'criticality': ['High', 'Medium', 'Low'][index % 3], 'score': 55 + (index * 7) % 46,
               'technology': ['Java, Azure', 'Python, Kafka', 'React, Node', '.NET, Azure'][index % 4],
               'environment': environment, 'release': release,
               'governance': ['Evidence complete', 'Evidence review required', 'Approval outstanding'][index % 3],
               'updated': (date(2025, 5, 12) - timedelta(days=index % 90)).isoformat(),
               'description': f'Fictional {domain.lower()} quality and delivery services.'}
        suite = {'_id': suite_id, 'applicationId': app_id, 'name': f'{name} quality suite',
                 'owner': owner, 'frequency': ['Daily', 'Weekly', 'Monthly'][index % 3],
                 'environment': environment, 'approval': 'Approved', 'data': 'Synthetic sample data', 'release': release}
        for collection, document in (('applications', app), ('test_suites', suite)):
            operations[collection].append(UpdateOne({'_id': document['_id']}, {'$setOnInsert': document}, upsert=True))
        for item, check in enumerate(checks):
            number = index * len(checks) + item
            test_name = f'{domain} {check}'
            asset = {'_id': f'TC-{100000 + number}', 'name': test_name, 'name_key': test_name.casefold(),
                     'applicationId': app_id, 'suiteId': suite_id, 'type': kinds[item],
                     'automation': 'Manual' if (index + item) % 3 == 0 else 'Automated',
                     'owner': owner, 'priority': ['High', 'Medium', 'Low'][(index + item) % 3],
                     'status': 'Active', 'approval': 'Approved', 'requirement': f'STORY-{100000 + number}'}
            status = ['Passed', 'Passed', 'Passed', 'Failed', 'Blocked'][(index + item) % 5]
            execution = {'_id': f'EX-{100000 + number}', 'suiteId': suite_id, 'applicationId': app_id,
                         'status': status, 'environment': environment,
                         'date': (date(2025, 5, 12) - timedelta(days=(index * 3 + item * 7) % 120)).isoformat(),
                         'duration': f'{8 + (index + item * 3) % 44} min',
                         'trigger': ['Pipeline', 'Scheduled', 'Manual'][(index + item) % 3],
                         'build': f'#{400 + index * 6 + item}', 'executor': owner,
                         'failure': {'Failed': 'Validation mismatch', 'Blocked': 'Environment unavailable'}.get(status, 'None recorded')}
            for collection, document in (('test_assets', asset), ('test_executions', execution)):
                operations[collection].append(UpdateOne({'_id': document['_id']}, {'$setOnInsert': document}, upsert=True))
    for collection, batch in operations.items():
        await db[collection].bulk_write(batch, ordered=True)


async def seed_execution_results(db: AsyncDatabase) -> None:
    """Insert fictional per-run results and build history without resetting records."""
    await db.execution_results.create_index([('executionId', 1), ('status', 1), ('_id', 1)])
    await db.execution_builds.create_index([('executionId', 1), ('sequence', -1)])
    results, builds = [], []
    for index in range(5):
        execution_id, suite_id, app_id = f'EX-{501 + index}', f'SUITE-{201 + index}', f'APP-{101 + index}'
        execution = await db.test_executions.find_one({'_id': execution_id, 'suiteId': suite_id, 'applicationId': app_id})
        suite = await db.test_suites.find_one({'_id': suite_id, 'applicationId': app_id})
        if not execution or not suite or not await db.applications.find_one({'_id': app_id}):
            continue
        for item in range(4):
            asset = await db.test_assets.find_one({'_id': f'TC-{1000 + index * 4 + item}', 'suiteId': suite_id, 'applicationId': app_id})
            if not asset:
                continue
            status = 'ERROR' if index == 2 else 'FAILED' if index == 4 and item == 3 else 'PASSED'
            error = {'ERROR': 'Environment unavailable', 'FAILED': 'Expected role was rejected'}.get(status, '')
            doc = {'_id': f'RES-{execution_id}-{item}', 'executionId': execution_id, 'suiteId': suite_id,
                   'applicationId': app_id, 'testKey': asset['_id'], 'summary': asset['name'],
                   'status': status, 'analysis': 'Root-caused' if status == 'FAILED' else 'In Progress' if status == 'ERROR' else 'Not Started',
                   'errorDescription': error, 'history': 'Simulated run', 'report': f'Sample report RPT-{index + 1}-{item + 1}',
                   'evidence': [{'type': 'Log', 'reference': f'LOG-{index + 1}-{item + 1}', 'description': 'Fictional log metadata; no file is connected.'},
                                {'type': 'Screenshot', 'reference': f'IMG-{index + 1}-{item + 1}', 'description': 'Fictional screenshot metadata; no file is connected.'}],
                   'source': 'Simulated; no external integration'}
            results.append(UpdateOne({'_id': doc['_id']}, {'$setOnInsert': doc}, upsert=True))
        for sequence in range(24):
            hidden = sequence == 7
            doc = {'_id': f'BUILD-{execution_id}-{sequence:02}', 'executionId': execution_id,
                   'suiteId': suite_id, 'applicationId': app_id, 'sequence': sequence,
                   'build': f'#{184 - index - sequence}', 'date': (date(2025, 5, 12 - index) - timedelta(days=sequence)).isoformat(),
                   'available': not hidden,
                   'passed': None if hidden else (0 if index == 2 else 3 if index == 4 else 4) if sequence == 0 else 3 if sequence % 4 == 0 else 4,
                   'failed': None if hidden else (1 if index == 4 else 0) if sequence == 0 else 1 if sequence % 4 == 0 else 0,
                   'other': None if hidden else 4 if sequence == 0 and index == 2 else 0, 'source': 'Simulated build history'}
            builds.append(UpdateOne({'_id': doc['_id']}, {'$setOnInsert': doc}, upsert=True))
    if results:
        await db.execution_results.bulk_write(results, ordered=True)
    if builds:
        await db.execution_builds.bulk_write(builds, ordered=True)


async def seed_platform(db: AsyncDatabase) -> None:
    """Insert fictional platform history without overwriting decisions."""
    names = ['Planning & Design Agent', 'Test Case Generation Agent', 'Execution Agent',
             'Autonomous Exploration Test Agent', 'Critic Agent', 'Test Data Agent',
             'Quality Intelligence Agent', 'Release Readiness Agent']
    purposes = ['Review planning coverage', 'Propose test cases', 'Summarize execution results',
                'Describe exploration opportunities', 'Flag evidence gaps', 'Review data readiness',
                'Summarize quality signals', 'Describe release readiness']
    records = {'platform_agents': [], 'platform_activity': [], 'platform_reviews': [],
               'platform_policies': [], 'platform_nodes': [], 'platform_edges': [],
               'platform_test_data': [], 'platform_integrations': [], 'platform_users': [],
               'platform_insights': []}
    for index, name in enumerate(names):
        agent_id = f'AGENT-{index + 1:02d}'
        app_id = f'APP-{101 + index % 5}'
        records['platform_agents'].append({'_id': agent_id, 'name': name, 'purpose': purposes[index],
            'status': ['Active', 'Idle', 'Learning', 'Disabled'][index % 4], 'executionsToday': 3 + index,
            'accuracy': 88 + index, 'version': '1.0 sample', 'prompt': 'Sample prompt requires human review.',
            'policyId': 'POL-01', 'applicationId': app_id})
        records['platform_activity'].append({'_id': f'ACT-{index + 1:02d}', 'agentId': agent_id,
            'activity': purposes[index], 'status': ['SUCCESS', 'REVIEW', 'NEW FINDING'][index % 3],
            'applicationId': app_id, 'time': '2025-05-12 09:30 UTC'})
    records['platform_reviews'].extend([
        {'_id': 'REV-01', 'agentId': 'AGENT-05', 'applicationId': 'APP-101', 'finding': 'Claims evidence requires human review', 'status': 'Pending', 'confidence': 0.72, 'history': []},
        {'_id': 'REV-02', 'agentId': 'AGENT-08', 'applicationId': 'APP-103', 'finding': 'Enrollment readiness requires escalation', 'status': 'Pending', 'confidence': 0.68, 'history': []},
    ])
    records['platform_policies'].append({'_id': 'POL-01', 'name': 'Human review of sample findings', 'version': '1.0', 'confidenceThreshold': 0.8, 'escalation': 'EQE leader', 'promptManagement': 'Sample prompt reviewed by a person', 'description': 'Illustrative policy only; no automated enforcement.'})
    node_types = ['Application', 'API', 'Service', 'Requirement', 'Story', 'Test Case', 'Test Suite', 'Execution', 'Defect', 'Environment', 'Test Data Set', 'Pipeline', 'Deployment', 'Incident', 'Person', 'Team', 'Vendor', 'Policy']
    for index, kind in enumerate(node_types):
        node = {'_id': f'NODE-{index + 1:02d}', 'type': kind, 'name': f'Claims {kind}', 'applicationId': 'APP-101'}
        if kind == 'Application':
            node['name'] = 'Claims Hub'
        if kind == 'Test Suite':
            node['suiteId'] = 'SUITE-201'
        records['platform_nodes'].append(node)
        if index:
            records['platform_edges'].append({'_id': f'EDGE-{index:02d}', 'sourceId': 'NODE-01', 'targetId': node['_id'], 'relation': ['Ownership', 'Dependency', 'Coverage', 'Traceability', 'Causation', 'Impact'][(index - 1) % 6]})
    for index, (name, segment, owner, _, _, _, _, _, environment, _, _) in enumerate(EXAMPLES):
        records['platform_test_data'].append({'_id': f'DATA-{index + 1:02d}', 'name': f'{name} masked sample', 'applicationId': f'APP-{101 + index}', 'suiteId': f'SUITE-{201 + index}', 'segment': segment, 'environment': environment, 'dataType': 'Synthetic sample', 'source': 'Fictional', 'sensitivity': 'Non-sensitive example', 'masking': 'Masked', 'synthetic': True, 'refreshDate': '2025-05-01', 'expirationDate': '2026-12-31', 'owner': owner, 'usage': 'Sample regression', 'status': 'Provisioned (simulated)'})
    systems = ['Azure DevOps', 'qTest', 'Jira', 'Jira Align', 'GitHub', 'GitLab', 'Jenkins', 'Harness', 'Azure Pipelines', 'SonarQube', 'Checkmarx', 'CAST', 'Dynatrace', 'Splunk', 'ServiceNow', 'Power BI', 'Microsoft Teams', 'Slack', 'Azure Entra ID', 'Okta', 'Workday', 'Fieldglass']
    for index, name in enumerate(systems):
        records['platform_integrations'].append({'_id': f'INT-{index + 1:02d}', 'name': name, 'systemType': 'Example system', 'owner': 'Platform operations', 'status': 'Error' if index == 2 else 'Connected', 'lastSync': '2025-05-12 (fictional)', 'frequency': 'Daily', 'errorCount': 1 if index == 2 else 0, 'authentication': 'Simulated only', 'objects': 'Sample references', 'retryRules': 'Illustrative', 'audit': 'No connection or sync occurred'})
    records['platform_users'].append({'_id': 'USER-01', 'name': 'Demo User', 'email': 'demo@example.com', 'role': 'Platform Administrator', 'segment': 'Insurance', 'applicationAccess': 'Claims Hub', 'permissionLevel': 'Demo only', 'status': 'Sample', 'lastLogin': 'Not authenticated', 'authenticationSource': 'None', 'manager': 'Sample manager', 'vendor': False, 'accessReviewDate': '2025-05-12'})
    records['platform_insights'].append({'_id': 'INS-01', 'name': 'Claims evidence review', 'summary': 'Review sample evidence before the next release.', 'applicationId': 'APP-101', 'source': 'Fictional human-authored recommendation, not AI or measured outcome'})
    for collection, items in records.items():
        for item in items:
            await db[collection].update_one({'_id': item['_id']}, {'$setOnInsert': item}, upsert=True)
