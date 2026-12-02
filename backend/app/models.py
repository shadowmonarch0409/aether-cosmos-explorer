from datetime import datetime
from sqlalchemy import DateTime, Float, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column
from .database import Base


class SatelliteGP(Base):
    __tablename__ = "satellite_gp"

    norad_cat_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    object_name: Mapped[str] = mapped_column(String(128), index=True)
    object_id: Mapped[str] = mapped_column(String(32))
    epoch: Mapped[str] = mapped_column(String(64))
    mean_motion: Mapped[float] = mapped_column(Float)
    eccentricity: Mapped[float] = mapped_column(Float)
    inclination: Mapped[float] = mapped_column(Float)
    ra_of_asc_node: Mapped[float] = mapped_column(Float)
    arg_of_pericenter: Mapped[float] = mapped_column(Float)
    mean_anomaly: Mapped[float] = mapped_column(Float)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class SpaceWeatherKp(Base):
    __tablename__ = "space_weather_kp"

    time_tag: Mapped[str] = mapped_column(String(64), primary_key=True)
    kp_index: Mapped[float] = mapped_column(Float)
    a_running: Mapped[float] = mapped_column(Float, default=0.0)
    station_count: Mapped[int] = mapped_column(Integer, default=0)
    storm_scale: Mapped[str] = mapped_column(String(16), default="G0")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ExoplanetRecord(Base):
    __tablename__ = "exoplanet_records"

    pl_name: Mapped[str] = mapped_column(String(128), primary_key=True)
    hostname: Mapped[str] = mapped_column(String(128), index=True)
    sy_dist: Mapped[float | None] = mapped_column(Float, nullable=True)
    pl_rade: Mapped[float | None] = mapped_column(Float, nullable=True)
    pl_bmasse: Mapped[float | None] = mapped_column(Float, nullable=True)
    pl_eqt: Mapped[float | None] = mapped_column(Float, nullable=True)
    pl_orbper: Mapped[float | None] = mapped_column(Float, nullable=True)
    st_teff: Mapped[float | None] = mapped_column(Float, nullable=True)
    esi_score: Mapped[float] = mapped_column(Float, default=0.0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
