"""Validate fictional demand intake and decision requests."""
from datetime import date
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

Segment = Literal['Insurance', 'CenterWell', 'Growth', 'Corporate Functions', 'Shared Tech']
RequestType = Literal['New Application Onboarding', 'Test Automation Request', 'Test Data Request', 'Environment Request', 'Quality Dashboard Request', 'AI Experiment Request', 'Integration Request', 'Reporting Request', 'Governance Exception Request', 'Platform Enhancement Request', 'Resource Request (Employee / Fieldglass)']
Status = Literal['New', 'In Review', 'Queued', 'Approved', 'In Progress', 'On Hold', 'Delivered', 'Closed']


class IntakeInput(BaseModel):
    """Capture a validated request without accepting server-owned state."""
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True, allow_inf_nan=False)
    initiative: str = Field(min_length=1, max_length=120)
    requestType: RequestType
    requestor: str = Field(min_length=1, max_length=100)
    segment: Segment
    portfolio: Segment
    applicationId: str = Field(min_length=1, max_length=80)
    priority: Literal['High', 'Medium', 'Low']
    risk: Literal['High', 'Medium', 'Low']
    requestedDate: date
    goLiveDate: date
    owner: str = Field(default='', max_length=100)
    squad: str = Field(default='', max_length=100)
    estimatedFte: float = Field(ge=0, le=10000)
    expectedValue: str = Field(default='', max_length=500)
    dependencies: str = Field(default='', max_length=500)
    skills: str = Field(default='', max_length=500)
    environment: str = Field(default='', max_length=500)
    testData: str = Field(default='', max_length=500)
    notes: str = Field(default='', max_length=1000)
    attachments: str = Field(default='', max_length=500)
    riskReason: str = Field(default='', max_length=500)

    @model_validator(mode='after')
    def check_dates(self):
        """Reject a go-live date before the request date."""
        if self.goLiveDate < self.requestedDate:
            raise ValueError('Go-live date must not precede requested date')
        return self


class TriageInput(BaseModel):
    """Capture a status transition and its demonstrative audit reason."""
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    status: Literal['New', 'In Review', 'Queued', 'In Progress', 'On Hold', 'Delivered', 'Closed']
    actor: str = Field(min_length=1, max_length=100)
    reason: str = Field(min_length=3, max_length=500)


class ApprovalInput(BaseModel):
    """Capture a fictional approval decision and commitment."""
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True, allow_inf_nan=False)
    decision: Literal['Approved', 'Rejected', 'Pending']
    actor: str = Field(min_length=1, max_length=100)
    reason: str = Field(min_length=3, max_length=500)
    committedFte: float = Field(ge=0, le=10000)

    @model_validator(mode='after')
    def check_commitment(self):
        """Prevent non-approved decisions from claiming committed capacity."""
        if self.decision != 'Approved' and self.committedFte != 0:
            raise ValueError('Only approved demand may commit FTEs')
        return self
