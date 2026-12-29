"""Pydantic schemas and domain models for UnitVector."""

from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


CurrencyMode = Literal["INR", "USD"]


class SimulationLevers(BaseModel):
    """Interactive strategic levers controlled by the executive in real time."""

    # Pricing & Packaging levers
    price_lift_pct: float = Field(0.0, ge=-30.0, le=60.0, description="Flat price adjustment (%)")
    overage_threshold_pct: float = Field(
        100.0, ge=25.0, le=100.0, description="Percentile above which usage overage billing kicks in (100 = disabled)"
    )
    overage_capture_rate: float = Field(
        0.70, ge=0.0, le=1.5, description="Fraction of excess variable cost recovered + margin via usage tier"
    )
    price_elasticity: float = Field(
        0.35, ge=0.0, le=1.5, description="Churn sensitivity to effective price increase"
    )

    # Cost & Efficiency levers
    cogs_reduction_pct: float = Field(0.0, ge=-30.0, le=60.0, description="Infra/LLM/COGS efficiency gain (%)")
    cac_reduction_pct: float = Field(0.0, ge=-40.0, le=60.0, description="Acquisition efficiency gain (%)")
    churn_reduction_pct: float = Field(0.0, ge=-50.0, le=60.0, description="Retention improvement (%)")
    expansion_lift_pp: float = Field(0.0, ge=-10.0, le=20.0, description="Net expansion rate shift (percentage points/yr)")

    # Balance Sheet & Capital levers
    starting_cash: float = Field(76360000.0, ge=0.0, description="Starting cash balance in base units (INR or USD)")
    fixed_opex_monthly: float = Field(16185000.0, ge=0.0, description="Monthly fixed R&D + G&A OpEx")
    new_logos_monthly: int = Field(14, ge=0, le=500, description="Expected new logos added per month")

    # Stochastic Macro Regime
    horizon_months: int = Field(24, ge=6, le=36)
    n_simulations: int = Field(4000, ge=500, le=10000)
    macro_volatility: float = Field(0.18, ge=0.02, le=0.60, description="Annualized macro uncertainty")
    cogs_drift_annual: float = Field(0.06, ge=-0.30, le=0.60, description="Annual unit compute/COGS inflation")
    seed: int = Field(42, ge=1, le=999999)


class AnalyzeRequest(BaseModel):
    preset_id: str = "apex_ai"
    currency: CurrencyMode = "INR"
    levers: SimulationLevers = Field(default_factory=SimulationLevers)
    custom_rows: Optional[list[dict]] = None
    dataset_name: Optional[str] = None
    data_quality: Optional[dict] = None


class StressTestRequest(BaseModel):
    preset_id: str = "apex_ai"
    currency: CurrencyMode = "INR"
    levers: SimulationLevers = Field(default_factory=SimulationLevers)
    custom_rows: Optional[list[dict]] = None
    dataset_name: Optional[str] = None
    data_quality: Optional[dict] = None


class ColumnMapping(BaseModel):
    account_name: Optional[str] = None
    segment: Optional[str] = None
    plan: Optional[str] = None
    mrr: Optional[str] = None
    cogs: Optional[str] = None
    cac: Optional[str] = None
    usage_units: Optional[str] = None
    tenure_months: Optional[str] = None
    churned: Optional[str] = None


class WaitlistRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=160)
    company: str = Field(..., min_length=1, max_length=160)
    arr_band: str = Field("Pre-Seed / <$500K ARR", max_length=64)
    use_case: str = Field("Margin audit on sample/custom ledger", max_length=500)


class AnalyticsEventRequest(BaseModel):
    event_name: str = Field(..., max_length=64)
    page: str = Field("/", max_length=64)
