"""Seed linked, fictional in-sprint and program increment snapshots."""
from pymongo.asynchronous.database import AsyncDatabase


async def seed_in_sprint(db: AsyncDatabase) -> None:
    """Insert immutable demonstration snapshots without resetting existing data."""
    examples = [
        ('Insurance', 'Claims Hub', 'Claims quality', 'APP-101'),
        ('Insurance', 'Claims Hub', 'Claims integration', 'APP-101'),
        ('CenterWell', 'Care Connect', 'Care quality', 'APP-102'),
        ('Growth', 'Member Enrollment', 'Enrollment quality', 'APP-103'),
        ('Corporate Functions', 'Workforce Portal', 'Workforce quality', 'APP-104'),
        ('Shared Tech', 'Identity Services', 'Platform quality', 'APP-105'),
    ]
    for index, (portfolio, project, squad, application_id) in enumerate(examples):
        app_index = int(application_id.split('-')[1]) - 101
        test_base = 1000 + app_index * 4
        story_base = 310 + app_index * 4
        for sprint in ('Sprint 24', 'Sprint 25'):
            suffix = '24' if sprint.endswith('24') else '25'
            snapshot = {'_id': f'SPRINT-{index}-{suffix}', 'portfolio': portfolio, 'project': project,
                        'squad': squad, 'sprint': sprint, 'applicationId': application_id,
                        'stories': [
                            {'id': f'STORY-{story_base}', 'jiraTickets': 2, 'tests': [{'id': f'TC-{test_base}', 'category': 'Automated'}]},
                            {'id': f'STORY-{story_base + 1}', 'jiraTickets': 1, 'tests': [{'id': f'TC-{test_base + 1}', 'category': 'Automated'}]},
                            {'id': f'STORY-{story_base + 2}', 'jiraTickets': 1, 'tests': [{'id': f'TC-{test_base + 2}', 'category': 'Manual'}]},
                            {'id': f'STORY-{story_base + 3}', 'jiraTickets': 1, 'tests': []},
                            {'id': f'SAMPLE-STORY-{index}-{suffix}', 'jiraTickets': 2, 'tests': [{'id': f'SAMPLE-NR-{index}-{suffix}', 'category': 'Not Required'}, {'id': f'SAMPLE-NF-{index}-{suffix}', 'category': 'Not Feasible'}]},
                        ],
                        'defects': [{'id': f'SAMPLE-DEF-{index}-{suffix}-1', 'status': 'Open', 'acherId': None},
                                    {'id': f'SAMPLE-DEF-{index}-{suffix}-2', 'status': 'Closed', 'acherId': f'ACH-{index}'}],
                        'source': 'Fictional snapshot; no Jira or automation integration.'}
            await db.sprint_snapshots.update_one({'_id': snapshot['_id']}, {'$setOnInsert': snapshot}, upsert=True)
        for pi in range(1, 8):
            history = {'_id': f'SPRINT-PI-{index}-{pi}', 'portfolio': portfolio, 'project': project,
                       'squad': squad, 'applicationId': application_id, 'pi': f'PI-{pi:02d}',
                       'automationInSprint': 5 + pi + index, 'automationBacklog': 17 - pi + index,
                       'jiraTickets': 13 + pi + index, 'testCases': 9 + pi + index,
                       'stories': 8 + pi + index, 'completedStories': 6 + pi + index,
                       'source': 'Fictional historical snapshot; no external integration.'}
            await db.sprint_pi_snapshots.update_one({'_id': history['_id']}, {'$setOnInsert': history}, upsert=True)
