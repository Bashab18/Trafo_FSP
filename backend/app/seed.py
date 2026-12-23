import os
from argon2 import PasswordHasher
from sqlalchemy import select
from .db import Base, engine, SessionLocal
from .models import Tenant, TenantMembership, User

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
