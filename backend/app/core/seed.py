"""Seed fictional applications that match the linked local examples."""
from datetime import date, timedelta
from pymongo.asynchronous.database import AsyncDatabase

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
    """Insert each original example only if its identity is absent."""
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
    await seed_platform(db)
    schedule = {"_id": "SCH-1", "name": "Claims weekly regression", "applicationId": "APP-101", "suiteId": "SUITE-201", "environment": "QA", "frequency": "Weekly", "time": "08:00", "timezone": "America/New_York", "status": "Active", "owner": "Maya Patel"}
    if not await db["seed_deletions"].find_one({"_id": "SCH-1"}):
        await db["schedules"].update_one({"_id": "SCH-1"}, {"$setOnInsert": schedule}, upsert=True)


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
