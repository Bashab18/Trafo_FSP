import os
from argon2 import PasswordHasher
from sqlalchemy import select
from .db import Base, engine, SessionLocal
from .models import Tenant, TenantMembership, User

def bootstrap_admin() -> bool:
    """Create the first administrator only while the database is empty."""
    email = os.getenv("ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("ADMIN_PASSWORD", "")
    if not email and not password:
        return False
    if not email or "@" not in email or not password or len(password) < 12:
        raise RuntimeError("Set a valid ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters together")
    with SessionLocal() as db:
        if db.scalar(select(User.id).limit(1)) is not None:
            existing = db.scalar(select(User).where(User.email == email))
            if existing and db.scalar(select(TenantMembership).where(
                TenantMembership.user_id == existing.id, TenantMembership.role == "ADMIN"
            )):
                return False
            raise RuntimeError("Administrator bootstrap requires an empty user database")
        tenant = Tenant(name=os.getenv("TENANT_NAME", "Build Projects"))
        user = User(email=email, password_hash=PasswordHasher().hash(password), display_name="Administrator")
        db.add_all([tenant, user])
        db.flush()
        db.add(TenantMembership(tenant_id=tenant.id, user_id=user.id, role="ADMIN"))
        db.commit()
    return True


def main():
    Base.metadata.create_all(engine)
    db = SessionLocal()
    email = os.getenv("ADMIN_EMAIL", "admin@transformer-fsp.local").lower()
    password = os.getenv("ADMIN_PASSWORD")
    if not password:
        raise RuntimeError("ADMIN_PASSWORD must be set before creating an administrator")
    user = db.scalar(select(User).where(User.email == email))
    if not user:
        tenant = Tenant(name=os.getenv("TENANT_NAME", "Local Transformer FSP"))
        user = User(email=email, password_hash=PasswordHasher().hash(password), display_name="Local Administrator")
        db.add_all([tenant, user]); db.flush()
        db.add(TenantMembership(tenant_id=tenant.id, user_id=user.id, role="ADMIN")); db.commit()
        print(f"Created {email}; password supplied via ADMIN_PASSWORD.")
    else: print(f"User already exists: {email}")
    db.close()
if __name__ == "__main__": main()
