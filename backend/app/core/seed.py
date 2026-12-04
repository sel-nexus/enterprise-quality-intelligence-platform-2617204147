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
