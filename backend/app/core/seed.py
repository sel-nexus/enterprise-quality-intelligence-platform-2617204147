"""Seed fictional applications that match the linked local examples."""
from pymongo.asynchronous.database import AsyncDatabase

EXAMPLES = [
    ("Claims Hub", "Insurance", "Maya Patel", "Claims", "Production", "High", 84, "Java, Azure", "Production", "Claims 24.4", "Evidence review required"),
    ("Care Connect", "CenterWell", "Jordan Lee", "Care", "Production", "Medium", 79, "React, Node", "QA", "Care 8.2", "Evidence complete"),
    ("Member Enrollment", "Growth", "Avery Brooks", "Enrollment", "Pre-Prod", "High", 68, "Java, Kafka", "Pre-Prod", "Enrollment 5.1", "Approval outstanding"),
    ("Workforce Portal", "Corporate Functions", "Morgan Davis", "Workforce", "Production", "Low", 88, ".NET, Azure", "Production", "Workforce 3.6", "Evidence complete"),
    ("Identity Services", "Shared Tech", "Riley Chen", "Platform", "Production", "Medium", 82, "Python, OAuth", "QA", "Identity 9.0", "Evidence complete"),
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
    schedule = {"_id": "SCH-1", "name": "Claims weekly regression", "applicationId": "APP-101", "suiteId": "SUITE-201", "environment": "QA", "frequency": "Weekly", "time": "08:00", "timezone": "America/New_York", "status": "Active", "owner": "Maya Patel"}
    if not await db["seed_deletions"].find_one({"_id": "SCH-1"}):
        await db["schedules"].update_one({"_id": "SCH-1"}, {"$setOnInsert": schedule}, upsert=True)
