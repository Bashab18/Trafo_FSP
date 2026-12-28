"""Pydantic boundary types for catalogue-backed API validation consumers."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from .validation_catalogue import validate_by_rule


class CatalogueFieldInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rule_id: str = Field(min_length=1)
    value: Any = None
    required: bool = False


class CatalogueFieldResult(BaseModel):
    rule_id: str
    errors: list[str]
    warnings: list[str]


def validate_catalogue_input(request: CatalogueFieldInput) -> CatalogueFieldResult:
    return CatalogueFieldResult(**validate_by_rule(request.rule_id, request.value, required=request.required))
