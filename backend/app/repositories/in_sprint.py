"""Aggregate fictional sprint snapshots from MongoDB."""
from pymongo.asynchronous.database import AsyncDatabase


class InSprintRepository:
    """Read bounded option lists, metrics, trend history, and defect pages."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the repository to the configured database."""
        self.db = db

    async def aggregate(self, collection: str, pipeline: list[dict]) -> list[dict]:
        """Execute a bounded aggregation."""
        return await (await self.db[collection].aggregate(pipeline)).to_list(None)

    async def dashboard(self, filters: dict, limit: int, offset: int) -> dict:
        """Summarize matching snapshots and six most recent matching program increments."""
        match = {key: value for key, value in filters.items() if value}
        choices = await self.aggregate('sprint_snapshots', [
            {'$group': {'_id': None, **{key: {'$addToSet': f'${key}'} for key in ('portfolio', 'project', 'squad', 'sprint')}}},
            {'$project': {'_id': 0, **{key: {'$slice': [{'$sortArray': {'input': f'${key}', 'sortBy': 1}}, 100]} for key in ('portfolio', 'project', 'squad', 'sprint')}}},
        ])
        stories = await self.aggregate('sprint_snapshots', [
            {'$match': match}, {'$unwind': '$stories'},
            {'$project': {'tests': '$stories.tests', 'tickets': '$stories.jiraTickets'}},
            {'$project': {'tickets': 1, 'categories': '$tests.category', 'count': {'$size': '$tests'}}},
            {'$group': {'_id': None, 'stories': {'$sum': 1}, 'tickets': {'$sum': '$tickets'},
                        'onlyAutomated': {'$sum': {'$cond': [{'$and': [{'$gt': ['$count', 0]}, {'$setEquals': ['$categories', ['Automated']]}]}, 1, 0]}},
                        'withoutTest': {'$sum': {'$cond': [{'$eq': ['$count', 0]}, 1, 0]}},
                        'manual': {'$sum': {'$cond': [{'$in': ['Manual', '$categories']}, 1, 0]}},
                        'other': {'$sum': {'$cond': [{'$and': [{'$gt': ['$count', 0]}, {'$not': [{'$in': ['Manual', '$categories']}]}, {'$not': [{'$setEquals': ['$categories', ['Automated']]}]}]}, 1, 0]}}}},
            {'$project': {'_id': 0}},
        ])
        tests = await self.aggregate('sprint_snapshots', [
            {'$match': match}, {'$unwind': '$stories'}, {'$unwind': '$stories.tests'},
            {'$group': {'_id': '$stories.tests.id', 'category': {'$first': '$stories.tests.category'}}},
            {'$group': {'_id': '$category', 'count': {'$sum': 1}}}, {'$sort': {'_id': 1}}, {'$limit': 4},
        ])
        defects = await self.aggregate('sprint_snapshots', [
            {'$match': match}, {'$unwind': '$defects'},
            {'$group': {'_id': '$squad', 'total': {'$sum': 1},
                        'open': {'$sum': {'$cond': [{'$eq': ['$defects.status', 'Open']}, 1, 0]}},
                        'closed': {'$sum': {'$cond': [{'$eq': ['$defects.status', 'Closed']}, 1, 0]}},
                        'withoutAcher': {'$sum': {'$cond': [{'$not': ['$defects.acherId']}, 1, 0]}}}},
            {'$sort': {'_id': 1}},
            {'$facet': {'items': [{'$skip': offset}, {'$limit': limit}],
                        'totals': [{'$group': {'_id': None, 'squads': {'$sum': 1}, 'total': {'$sum': '$total'}, 'open': {'$sum': '$open'}, 'closed': {'$sum': '$closed'}, 'withoutAcher': {'$sum': '$withoutAcher'}}}]}},
        ])
        trend_match = {key: value for key, value in match.items() if key != 'sprint'}
        trends = await self.aggregate('sprint_pi_snapshots', [
            {'$match': trend_match}, {'$group': {'_id': '$pi', **{key: {'$sum': f'${key}'} for key in ('automationInSprint', 'automationBacklog', 'jiraTickets', 'testCases', 'stories', 'completedStories')}}},
            {'$sort': {'_id': -1}}, {'$limit': 6}, {'$sort': {'_id': 1}},
        ])
        empty_stories = {'stories': 0, 'tickets': 0, 'onlyAutomated': 0, 'withoutTest': 0, 'manual': 0, 'other': 0}
        result = defects[0]
        return {'options': choices[0] if choices else {key: [] for key in ('portfolio', 'project', 'squad', 'sprint')},
                'storyMetrics': stories[0] if stories else empty_stories,
                'testCategories': {item['_id']: item['count'] for item in tests},
                'trends': [{'pi': item['_id'], **{key: value for key, value in item.items() if key != '_id'}} for item in trends],
                'defects': {'items': [{'squad': item['_id'], **{key: value for key, value in item.items() if key != '_id'}} for item in result['items']],
                            'totals': {key: value for key, value in result['totals'][0].items() if key != '_id'} if result['totals'] else {'squads': 0, 'total': 0, 'open': 0, 'closed': 0, 'withoutAcher': 0},
                            'limit': limit, 'offset': offset}}
