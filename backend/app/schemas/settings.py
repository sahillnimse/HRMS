"""Pydantic v2 schemas for Phase B settings registry, previews, integrations, and template history."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


SettingEffect = Literal["live", "recompute", "new_only"]
SettingType = Literal["int", "float", "bool", "string", "string_list", "json"]


class SettingItemResponse(BaseModel):
    key: str
    label: str
    category: str
    description: str
    value_type: SettingType
    value: Any
    default_value: Any
    is_overridden: bool = False
    min_value: Optional[float] = None
    max_value: Optional[float] = None
    min_role: str = "admin"
    effect: SettingEffect
    effect_note: str
    version: int = 1
    updated_by: Optional[UUID] = None
    updated_by_name: Optional[str] = None
    updated_at: Optional[datetime] = None


class IntegrationStatusItem(BaseModel):
    key: str
    label: str
    configured: bool
    status: Literal["healthy", "degraded", "not_configured"]
    summary: str
    details: Dict[str, Any] = Field(default_factory=dict)


class SettingsRegistryResponse(BaseModel):
    settings_version: int
    items: List[SettingItemResponse]
    integrations: List[IntegrationStatusItem]


class SettingUpdateRequest(BaseModel):
    value: Any


class SettingPreviewResponse(BaseModel):
    key: str
    proposed_value: Any
    current_value: Any
    effect: SettingEffect
    summary: str
    affected_count: int = 0
    details: Dict[str, Any] = Field(default_factory=dict)


class UnmappedSkillItem(BaseModel):
    skill: str
    candidate_count: int
    job_count: int
    total_count: int


class EmailTemplateVersionResponse(BaseModel):
    id: UUID
    template_id: UUID
    version: int
    subject: str
    body: str
    edited_by: Optional[UUID] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
