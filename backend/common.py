import os
import socket
from zoneinfo import ZoneInfo
from datetime import datetime, timezone
from typing import Optional

# Single-entity canonical accounts (Hardhat local #0..#4; overridden in production via env/deployments)
PARTICIPANT_ADDRESSES = {
    "admin": "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
    "farmer": "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    "logistics": "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
    "darkstore": "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
    "consumer": "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
}

ROLE_LABELS = {
    "admin": "Admin",
    "farmer": "Farmer",
    "logistics": "Logistics Manager",
    "darkstore": "Dark Store Manager",
    "consumer": "Consumer",
}

ROLE_TO_ONCHAIN_MAP = {
    "farmer": "FARMER_ROLE",
    "logistics": "LOGISTICS_ROLE",
    "darkstore": "RETAILER_ROLE",
    "retailer": "RETAILER_ROLE",
    "consumer": "CONSUMER_ROLE",
    "admin": "DEFAULT_ADMIN_ROLE",
}

STATE_LABELS = {
    "REGISTERED": "Created / Harvested",
    "IN_TRANSIT": "In Transit (Logistics)",
    "IN_STORAGE": "Stored (Dark Store)",
    "AT_RETAIL": "Listed for Retail",
    "SOLD": "Purchased (Consumer)",
}

DISPLAY_TZ = ZoneInfo(os.getenv("APP_TIMEZONE", "Asia/Kolkata"))


def normalize_role(role: Optional[str]) -> str:
    if not role:
        return "farmer"
    r = role.strip().lower().replace("_", "").replace("-", "").replace(" ", "")
    if r in ("farmer", "producer"):
        return "farmer"
    if r in ("logistics", "logisticsmanager", "carrier", "transporter"):
        return "logistics"
    if r in ("darkstore", "darkstoremanager", "retailer", "store"):
        return "darkstore"
    if r in ("consumer", "customer", "buyer"):
        return "consumer"
    if r in ("admin", "administrator"):
        return "admin"
    return "farmer"


def role_label(role: Optional[str]) -> str:
    return ROLE_LABELS.get(normalize_role(role), "Farmer")


def address_to_role(address: Optional[str], contract_map: Optional[dict] = None) -> str:
    if not address:
        return "Unknown"
    low = address.lower()
    for r, addr in PARTICIPANT_ADDRESSES.items():
        if addr.lower() == low:
            return ROLE_LABELS[r]
    if contract_map:
        for name, addr in contract_map.items():
            if addr and addr.lower() == low:
                return f"Contract:{name}"
    return f"{address[:6]}...{address[-4:]}"


def _as_utc_datetime(dt_val):
    if isinstance(dt_val, str):
        try:
            dt_val = datetime.fromisoformat(dt_val.replace("Z", "+00:00"))
        except ValueError:
            return None
    if isinstance(dt_val, datetime):
        return dt_val if dt_val.tzinfo else dt_val.replace(tzinfo=timezone.utc)
    return None


def format_local_timestamp(dt_val, fmt="%Y-%m-%d %H:%M") -> str:
    if not dt_val:
        return ""
    dt = _as_utc_datetime(dt_val)
    if dt is None:
        return str(dt_val)[:16]
    return dt.astimezone(DISPLAY_TZ).strftime(fmt)


def iso_utc(dt_val) -> Optional[str]:
    dt = _as_utc_datetime(dt_val) if dt_val else None
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z") if dt else None


def get_local_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        try:
            return socket.gethostbyname(socket.gethostname())
        except Exception:
            return "127.0.0.1"


def _meta_float(text) -> Optional[float]:
    try:
        return float(str(text).strip())
    except (TypeError, ValueError):
        return None


def origin_meta_value(origin, key: str) -> Optional[float]:
    for part in str(origin or "").split("||"):
        part = part.strip()
        if part.startswith(f"{key}="):
            return _meta_float(part[len(key) + 1:])
    return None


def _parse_batch_meta(b):
    keys = b.keys() if hasattr(b, "keys") else []
    origin = b["origin_farm"] if "origin_farm" in keys else ""
    cat = b["category"] if "category" in keys and b["category"] else ""
    qty_kg = float(b["quantity_kg"]) if "quantity_kg" in keys and b["quantity_kg"] is not None else 500.0
    price_paise = int(b["farmer_base_price_paise"]) if "farmer_base_price_paise" in keys and b["farmer_base_price_paise"] is not None else 0
    if "||cat=" in str(origin):
        for part in str(origin).split("||"):
            if part.startswith("cat="):
                cat = part.replace("cat=", "").strip()
        parsed_qty = origin_meta_value(origin, "qty")
        parsed_price = origin_meta_value(origin, "price")
        if parsed_qty is not None:
            qty_kg = parsed_qty * 1000.0 if parsed_qty < 20.0 else parsed_qty
        if parsed_price is not None and price_paise == 0:
            price_paise = int(round(parsed_price * 100))
    return cat, qty_kg / 1000.0, price_paise / 100.0


def _resolve_category_id(crop_name: str, given_cat: str = ""):
    if given_cat:
        g = given_cat.lower().strip()
        if "fruit" in g and "dry" not in g:
            return "fruits"
        if "veg" in g:
            return "vegetables"
        if "grain" in g:
            return "grains"
        if "pulse" in g or "legume" in g:
            return "pulses"
        if "spice" in g:
            return "spices"
        if "dry" in g or "nut" in g:
            return "dryfruits"

    cn = (crop_name or "").lower().strip()
    if any(k in cn for k in ["mango", "banana", "apple", "fruit", "orange", "grape", "papaya", "guava", "pomegranate", "berry", "melon", "strawberr"]):
        return "fruits"
    if any(k in cn for k in ["tomato", "potato", "onion", "veg", "cabbage", "carrot", "spinach", "cauliflower", "brinjal", "cucumber"]):
        return "vegetables"
    if any(k in cn for k in ["wheat", "rice", "grain", "corn", "barley", "millet", "oats", "sharbati", "basmati"]):
        return "grains"
    if any(k in cn for k in ["chickpea", "gram", "pulse", "dal", "lentil", "bean", "soy", "moong", "tur", "urad"]):
        return "pulses"
    if any(k in cn for k in ["chilli", "turmeric", "spice", "pepper", "ginger", "garlic", "clove", "cardamom", "coriander", "cumin"]):
        return "spices"
    if any(k in cn for k in ["cashew", "almond", "walnut", "nut", "dryfruit", "raisin", "pistachio"]):
        return "dryfruits"
    return "vegetables"


def _resolve_crop_icon(crop_name: str, given_cat: str = "") -> str:
    cn = (crop_name or "").lower().strip()
    mapping = [
        ("tomato", "/images/tomato_only.png"),
        ("potato", "/images/potato_only.png"),
        ("mango", "/images/mango_only.png"),
        ("banana", "/images/banana_only.png"),
        ("apple", "/images/apple.png"),
        ("turmeric", "/images/turmeric_only.png"),
        ("chilli", "/images/chilli_only.png"),
        ("chili", "/images/chilli_only.png"),
        ("wheat", "/images/wheat_only.png"),
        ("sharbati", "/images/wheat_only.png"),
        ("rice", "/images/rice_only.png"),
        ("basmati", "/images/rice_only.png"),
        ("chickpea", "/images/chickpea_only.png"),
        ("moong", "/images/greengram_only.png"),
        ("green gram", "/images/greengram_only.png"),
        ("toor", "/images/toor_dal.png"),
        ("tur", "/images/toor_dal.png"),
        ("cashew", "/images/cashew_only.png"),
        ("almond", "/images/almond_only.png"),
    ]
    for key, path in mapping:
        if key in cn:
            return path
    cat_id = _resolve_category_id(crop_name, given_cat)
    cat_icons = {
        "fruits": "/images/fruits_ref.png",
        "vegetables": "/images/vegetables_ref.png",
        "grains": "/images/grains_ref.png",
        "pulses": "/images/pulses_ref.png",
        "spices": "/images/spices_ref.png",
        "dryfruits": "/images/dryfruits_ref.png",
    }
    return cat_icons.get(cat_id, "/images/vegetables_ref.png")
