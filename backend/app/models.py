from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Scenario(Base):
    __tablename__ = "scenarios"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    home_label: Mapped[str] = mapped_column(String(60), default="Home")
    away_label: Mapped[str] = mapped_column(String(60), default="Away")
    home_formation: Mapped[str] = mapped_column(String(30), default="")
    away_formation: Mapped[str] = mapped_column(String(30), default="")
    is_seed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)

    frames: Mapped[list["FrameRow"]] = relationship(
        back_populates="scenario", order_by="FrameRow.index", cascade="all, delete-orphan"
    )

    @property
    def frame_count(self) -> int:
        return len(self.frames)


class FrameRow(Base):
    __tablename__ = "frames"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id", ondelete="CASCADE"), index=True)
    index: Mapped[int] = mapped_column(Integer)
    label: Mapped[str] = mapped_column(String(120), default="")
    duration_ms: Mapped[int] = mapped_column(Integer, default=1400)
    players: Mapped[list] = mapped_column(JSON)
    ball: Mapped[dict] = mapped_column(JSON)
    passes: Mapped[list] = mapped_column(JSON, default=list)
    annotations: Mapped[list] = mapped_column(JSON, default=list)

    scenario: Mapped[Scenario] = relationship(back_populates="frames")
