from datetime import datetime
from pydantic import BaseModel, EmailStr, Field

from app.models.group import GroupRole, MembershipStatus


class GroupCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    currency: str = Field(default="INR", min_length=3, max_length=8)
    description: str | None = Field(default=None, max_length=500)


class GroupUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    currency: str | None = Field(default=None, min_length=3, max_length=8)
    description: str | None = Field(default=None, max_length=500)
    allow_member_expenses: bool | None = None


class GroupResponse(BaseModel):
    id: str
    name: str
    currency: str = "INR"
    description: str | None = None
    allow_member_expenses: bool = True
    created_by: str
    my_role: GroupRole
    created_at: datetime
    updated_at: datetime


class GroupMemberResponse(BaseModel):
    membership_id: str
    user_id: str
    email: EmailStr
    display_name: str
    role: GroupRole
    status: MembershipStatus
    joined_at: datetime


class GroupMemberUpdateRequest(BaseModel):
    role: GroupRole | None = None
    status: MembershipStatus | None = None


class InvitationSummaryResponse(BaseModel):
    id: str
    group_id: str
    email: EmailStr
    intended_role: GroupRole
    expires_at: datetime
    accepted_at: datetime | None
    created_at: datetime


class InvitationCreateRequest(BaseModel):
    email: EmailStr
    intended_role: GroupRole = GroupRole.member


class GroupAddMemberRequest(BaseModel):
    email: EmailStr
    role: GroupRole = GroupRole.member


class InvitationResponse(BaseModel):
    id: str
    group_id: str
    email: EmailStr
    intended_role: GroupRole
    expires_at: datetime
    accepted_at: datetime | None
    invite_token: str


class AcceptInvitationRequest(BaseModel):
    token: str = Field(min_length=10, max_length=512)


class AcceptInvitationResponse(BaseModel):
    group_id: str
    group_name: str
    role: GroupRole
    message: str
