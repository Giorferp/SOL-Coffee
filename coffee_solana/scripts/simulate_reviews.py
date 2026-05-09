import asyncio
import os
import json
import hashlib
import struct
import time
import numpy as np

from solana.rpc.async_api import AsyncClient
from solders.keypair import Keypair
from solders.pubkey import Pubkey
from solders.system_program import ID as SYS_PROGRAM_ID
from solders.instruction import Instruction, AccountMeta
from solders.transaction import Transaction

# --- CONFIGURACIÓN TÉCNICA ---
PROGRAM_ID = Pubkey.from_string("BuVKg3vpXqEPWZYhyME26rzZn7T2wHpgdaYe4kmML3Ht")
SYSVAR_INSTRUCTIONS_ID = Pubkey.from_string("Sysvar1nstructions1111111111111111111111111")
ED25519_PROGRAM_ID = Pubkey.from_string("Ed25519SigVerify111111111111111111111111111")
GEO_SCALE = 1_000_000

# --- CÁLCULO DE DISCRIMINADORES MATEMÁTICAMENTE EXACTOS ---
def get_discriminator(instruction_name: str) -> bytes:
    # Anchor usa el SHA-256 de "global:<nombre_de_la_funcion>" y toma los primeros 8 bytes
    return hashlib.sha256(f"global:{instruction_name}".encode('utf-8')).digest()[:8]

DESC_INITIALIZE = get_discriminator("initialize_shop")
DESC_ADD_REVIEW = get_discriminator("add_review")

def create_ed25519_instruction(signer: Keypair, message: bytes) -> Instruction:
    """Construye manualmente la instrucción precompilada Ed25519 de Solana."""
    num_signatures = 1
    padding = 0
    signature_offset = 16 + 32
    signature_instruction_index = 0xffff
    public_key_offset = 16
    public_key_instruction_index = 0xffff
    message_data_offset = 16 + 32 + 64
    message_data_size = len(message)
    message_instruction_index = 0xffff

    data = struct.pack(
        "<BBHHHHHHH",
        num_signatures,
        padding,
        signature_offset,
        signature_instruction_index,
        public_key_offset,
        public_key_instruction_index,
        message_data_offset,
        message_data_size,
        message_instruction_index
    )
    data += bytes(signer.pubkey())
    sig = signer.sign_message(message)
    data += bytes(sig)
    data += message

    return Instruction(ED25519_PROGRAM_ID, data, [])

def parse_shop_stats(data: bytes, name_len: int):
    """Parsea el buffer Borsh del state de CoffeeShop."""
    offset = 8 + 1 + 4 + name_len + 8 + 8 # skip disc, bump, name_len, name, lat, long
    avg_price = int.from_bytes(data[offset:offset+8], 'little')
    offset += 8
    total_rev = int.from_bytes(data[offset:offset+8], 'little')
    offset += 8
    weighted_rating = int.from_bytes(data[offset:offset+8], 'little')
    return avg_price, total_rev, weighted_rating

async def simulate_review(client, payer, shop_name, s_lat, s_lng, expected_to_fail=False):
    shop_pda, _ = Pubkey.find_program_address([b"shop", shop_name.encode("utf-8")], PROGRAM_ID)
    
    price_u64 = int(max(0.5, np.random.normal(3.00, 0.75)) * 100)
    rating_u8 = int(np.random.choice([1, 2, 3, 4, 5], p=[0.05, 0.1, 0.15, 0.3, 0.4]))
    
    inv_id = os.urandom(32)
    inv_pda, _ = Pubkey.find_program_address([b"invoice", bytes(shop_pda), inv_id], PROGRAM_ID)
    timestamp = int(time.time())

    # 1. Mensaje esperado por el contrato para la firma
    expected_message = price_u64.to_bytes(8, 'little') + bytes([rating_u8]) + inv_id
    ix_ed25519 = create_ed25519_instruction(payer, expected_message)

    # 2. Buffer para add_review
    data_rev = DESC_ADD_REVIEW
    data_rev += inv_id
    data_rev += price_u64.to_bytes(8, 'little')
    data_rev += rating_u8.to_bytes(1, 'little')
    data_rev += int(s_lat * GEO_SCALE).to_bytes(8, 'little', signed=True)
    data_rev += int(s_lng * GEO_SCALE).to_bytes(8, 'little', signed=True)
    data_rev += timestamp.to_bytes(8, 'little', signed=True)

    ix_rev = Instruction(
        PROGRAM_ID, data_rev,
        [
            AccountMeta(payer.pubkey(), True, True),
            AccountMeta(shop_pda, False, True),
            AccountMeta(inv_pda, False, True),
            AccountMeta(SYSVAR_INSTRUCTIONS_ID, False, False),
            AccountMeta(SYS_PROGRAM_ID, False, False),
        ]
    )

    try:
        bh = (await client.get_latest_blockhash()).value.blockhash
        tx_rev = Transaction.new_signed_with_payer([ix_ed25519, ix_rev], payer.pubkey(), [payer], bh)
        await client.send_transaction(tx_rev)
        if expected_to_fail:
            print("❌ ALERTA: La transacción de ataque fue aceptada (Falló la seguridad).")
        else:
            print(f"✅ {shop_name} | ${price_u64/100:.2f} | {rating_u8}★")
        return price_u64, rating_u8
    except Exception as e:
        if expected_to_fail:
            print(f"🛡️ BLOQUEADO (Ataque rechazado exitosamente por Solana): {e}")
        else:
            print(f"❌ Error inesperado: {e}")
        return None, None

async def main():
    wallet_path = os.path.expanduser("~/.config/solana/id.json")
    with open(wallet_path, "r") as f:
        payer = Keypair.from_bytes(bytes(json.load(f)))
    
    client = AsyncClient("https://api.devnet.solana.com")
    print(f"🚀 Iniciando Simulación de Alta Seguridad. Payer: {payer.pubkey()}")

    shops_data = [
        ("Cafetín de Ciencias", 10.488000, -66.890000),
        ("FACES", 10.487500, -66.891000),
        ("Ingeniería", 10.489000, -66.888000)
    ]

    print("\n=== FASE 1: Inicializando Locales ===")
    for name, lat, lng in shops_data:
        shop_pda, _ = Pubkey.find_program_address([b"shop", name.encode("utf-8")], PROGRAM_ID)
        info = await client.get_account_info(shop_pda)
        if info.value is None:
            print(f"🔨 Creando {name}...")
            data = DESC_INITIALIZE
            name_bytes = name.encode("utf-8")
            data += len(name_bytes).to_bytes(4, 'little')
            data += name_bytes
            data += int(lat * GEO_SCALE).to_bytes(8, 'little', signed=True)
            data += int(lng * GEO_SCALE).to_bytes(8, 'little', signed=True)

            ix = Instruction(
                PROGRAM_ID, data,
                [
                    AccountMeta(payer.pubkey(), True, True),
                    AccountMeta(shop_pda, False, True),
                    AccountMeta(SYS_PROGRAM_ID, False, False),
                ]
            )
            try:
                bh = (await client.get_latest_blockhash()).value.blockhash
                tx = Transaction.new_signed_with_payer([ix], payer.pubkey(), [payer], bh)
                await client.send_transaction(tx)
                print(f"✅ {name} inicializado.")
                await asyncio.sleep(2)
            except Exception as e:
                print(f"❌ Error inicializando: {e}")
        else:
            print(f"✔️ {name} ya existe.")

    print("\n=== FASE 2: Simulación de Ataque de Coordenadas Falsas ===")
    # Coordenadas fuera de la UCV (ej. El Hatillo)
    fake_lat, fake_lng = 10.420000, -66.820000
    await simulate_review(client, payer, shops_data[0][0], fake_lat, fake_lng, expected_to_fail=True)
    await asyncio.sleep(1)

    print("\n=== FASE 3: Simulación de 100 Reseñas Estocásticas y Consistencia ===")
    total_simulations = 100
    prices_history = {name: [] for name, _, _ in shops_data}
    
    for i in range(total_simulations):
        shop_name, s_lat, s_lng = shops_data[np.random.randint(0, len(shops_data))]
        p, r = await simulate_review(client, payer, shop_name, s_lat, s_lng)
        if p is not None:
            prices_history[shop_name].append(p)
        await asyncio.sleep(1) # Rate limit

    print("\n=== 📊 REPORTE ESTADÍSTICO DE CONVERGENCIA ===")
    for shop_name, _, _ in shops_data:
        shop_pda, _ = Pubkey.find_program_address([b"shop", shop_name.encode("utf-8")], PROGRAM_ID)
        info = await client.get_account_info(shop_pda)
        if info.value:
            avg_p, tot_r, w_rat = parse_shop_stats(info.value.data, len(shop_name.encode("utf-8")))
            sim_avg = np.mean(prices_history[shop_name]) if prices_history[shop_name] else 0
            
            print(f"🏪 {shop_name}:")
            print(f"   - Reseñas on-chain : {tot_r}")
            print(f"   - Media simulada   : ${sim_avg/100:.3f}")
            print(f"   - EMA On-Chain     : ${avg_p/100:.3f}")
            print(f"   - Weighted Rating  : {w_rat / 1_000_000:.3f}★")
            diff = abs(sim_avg - avg_p)
            print(f"   - Convergencia EMA : {'🟢 Óptima' if diff < 50 else '🟡 Lenta' if diff < 100 else '🔴 Anómala'} (Diff: ${diff/100:.3f})")

    await client.close()
    print("\n🏁 Análisis completado.")

if __name__ == "__main__":
    asyncio.run(main())