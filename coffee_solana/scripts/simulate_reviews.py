import asyncio
import os
import json
import hashlib
import numpy as np
from pathlib import Path

from solana.rpc.async_api import AsyncClient
from solders.keypair import Keypair
from solders.pubkey import Pubkey
from solders.system_program import ID as SYS_PROGRAM_ID
from solders.instruction import Instruction, AccountMeta
from solders.transaction import Transaction

# --- CONFIGURACIÓN TÉCNICA ---
PROGRAM_ID = Pubkey.from_string("BuVKg3vpXqEPWZYhyME26rzZn7T2wHpgdaYe4kmML3Ht")
GEO_SCALE = 1_000_000

# --- CÁLCULO DE DISCRIMINADORES MATEMÁTICAMENTE EXACTOS ---
def get_discriminator(instruction_name: str) -> bytes:
    # Anchor usa el SHA-256 de "global:<nombre_de_la_funcion>" y toma los primeros 8 bytes
    return hashlib.sha256(f"global:{instruction_name}".encode('utf-8')).digest()[:8]

DESC_INITIALIZE = get_discriminator("initialize_shop")
DESC_ADD_REVIEW = get_discriminator("add_review")

async def main():
    # 1. Carga de credenciales
    wallet_path = os.path.expanduser("~/.config/solana/id.json")
    with open(wallet_path, "r") as f:
        payer = Keypair.from_bytes(bytes(json.load(f)))
    
    client = AsyncClient("https://api.devnet.solana.com")
    print(f"🚀 Iniciando entorno de Bajo Nivel (Borsh Manual). Payer: {payer.pubkey()}")

    # 2. Datos de los Locales
    shops_data = [
        ("Cafetín de Ciencias", 10.488000, -66.890000),
        ("FACES", 10.487500, -66.891000),
        ("Ingeniería", 10.489000, -66.888000)
    ]

    # --- FASE 1: INICIALIZACIÓN ---
    print("\n=== FASE 1: Inicializando Locales (si no existen) ===")
    for name, lat, lng in shops_data:
        shop_pda, _ = Pubkey.find_program_address([b"shop", name.encode("utf-8")], PROGRAM_ID)
        
        info = await client.get_account_info(shop_pda)
        if info.value is None:
            print(f"🔨 Creando {name}...")
            
            # Construcción manual del Buffer (Borsh)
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
                await asyncio.sleep(2) # Esperar a que confirme
            except Exception as e:
                print(f"❌ Error al ejecutar 'Creando {name}': {e}")
        else:
            print(f"✔️ {name} ya existe.")

    # --- FASE 2: SIMULACIÓN ESTOCÁSTICA ---
    print("\n=== FASE 2: Simulación de 20 Reseñas Estocásticas ===")
    for i in range(20):
        # Selección aleatoria de local
        shop_name, s_lat, s_lng = shops_data[np.random.randint(0, len(shops_data))]
        shop_pda, _ = Pubkey.find_program_address([b"shop", shop_name.encode("utf-8")], PROGRAM_ID)
        
        # Generación de variables aleatorias
        price_u64 = int(max(0.5, np.random.normal(3.00, 0.75)) * 100)
        rating_u8 = int(np.random.choice([1, 2, 3, 4, 5], p=[0.05, 0.1, 0.15, 0.3, 0.4]))
        
        # PDA de la factura (Invoice)
        inv_id = os.urandom(32)
        inv_pda, _ = Pubkey.find_program_address([b"invoice", inv_id], PROGRAM_ID)
        
        # Construcción manual del Buffer para add_review
        data_rev = DESC_ADD_REVIEW
        data_rev += inv_id
        data_rev += price_u64.to_bytes(8, 'little')
        data_rev += rating_u8.to_bytes(1, 'little')
        data_rev += int(s_lat * GEO_SCALE).to_bytes(8, 'little', signed=True)
        data_rev += int(s_lng * GEO_SCALE).to_bytes(8, 'little', signed=True)

        ix_rev = Instruction(
            PROGRAM_ID, data_rev,
            [
                AccountMeta(payer.pubkey(), True, True), # reviewer
                AccountMeta(shop_pda, False, True),      # coffee_shop
                AccountMeta(inv_pda, False, True),       # invoice_marker
                AccountMeta(SYS_PROGRAM_ID, False, False),
            ]
        )

        try:
            bh = (await client.get_latest_blockhash()).value.blockhash
            tx_rev = Transaction.new_signed_with_payer([ix_rev], payer.pubkey(), [payer], bh)
            await client.send_transaction(tx_rev)
            print(f"✅ [{i+1}/20] {shop_name} | ${price_u64/100:.2f} | {rating_u8}★")
        except Exception as e:
            print(f"❌ Error al ejecutar '[{i+1}/20] {shop_name} | ${price_u64/100:.2f} | {rating_u8}★': {e}")
        
        await asyncio.sleep(1.5) # Pausa para evitar rate-limits del RPC de Devnet

    await client.close()
    print("\n🏁 Simulación completada.")

if __name__ == "__main__":
    asyncio.run(main())