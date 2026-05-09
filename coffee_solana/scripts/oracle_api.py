import os
import time
import math
import json
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from solders.keypair import Keypair

app = FastAPI(title="Coffee Oracle Authority")

class ReviewSignatureRequest(BaseModel):
    user_pubkey: str
    shop_pubkey: str
    user_lat: float
    user_long: float
    price: float
    rating: int
    invoice_id: str

class ReviewSignatureResponse(BaseModel):
    signature_hex: str
    timestamp: int

def load_oracle_keypair() -> Keypair:
    """
    Carga el Keypair del oráculo en memoria.
    """
    secret_key_str: str | None = os.getenv("ORACLE_PRIVATE_KEY")
    if not secret_key_str:
        # Fallback de desarrollo para evitar caídas del servidor si falta el .env
        print("WARNING: ORACLE_PRIVATE_KEY missing. Using ephemeral keypair.")
        return Keypair()
    
    try:
        secret_key_bytes: bytes = bytes(json.loads(secret_key_str))
        return Keypair.from_bytes(secret_key_bytes)
    except json.JSONDecodeError:
        return Keypair.from_base58_string(secret_key_str)

def get_official_shop_coordinates(shop_pubkey: str) -> tuple[float, float]:
    """
    Recupera las coordenadas reales del local comercial.
    """
    # TODO: Implementar conexión con PostgreSQL/Supabase
    # Se retorna un mock para que el endpoint sea funcional
    return (10.4806, -66.9036)

def calculate_haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Calcula la distancia geodésica en metros.
    """
    EARTH_RADIUS_METERS: float = 6371000.0

    phi1: float = math.radians(lat1)
    phi2: float = math.radians(lat2)
    delta_phi: float = math.radians(lat2 - lat1)
    delta_lambda: float = math.radians(lon2 - lon1)

    a: float = (math.sin(delta_phi / 2.0) ** 2) + \
               (math.cos(phi1) * math.cos(phi2) * (math.sin(delta_lambda / 2.0) ** 2))
    
    c: float = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))

    return EARTH_RADIUS_METERS * c

@app.post("/sign_review", response_model=ReviewSignatureResponse)
async def sign_review(request: ReviewSignatureRequest) -> ReviewSignatureResponse:
    official_lat, official_long = get_official_shop_coordinates(request.shop_pubkey)
    
    distance: float = calculate_haversine_distance(
        request.user_lat, request.user_long,
        official_lat, official_long
    )
    
    if distance > 50.0:
        raise HTTPException(
            status_code=400, 
            detail=f"Distance validation failed. User is {distance:.2f}m away, maximum is 50m."
        )
        
    current_timestamp: int = int(time.time())
    
    payload_str: str = f"{request.invoice_id}:{current_timestamp}"
    payload_bytes: bytes = payload_str.encode('utf-8')
    
    oracle_keypair: Keypair = load_oracle_keypair()
    signature = oracle_keypair.sign_message(payload_bytes)
    
    return ReviewSignatureResponse(
        signature_hex=signature.hex(),
        timestamp=current_timestamp
    )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
