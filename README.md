# ☕ Coffee Index UCV — Solana Devnet

Dev3pack Project Leaderboard:
https://hack.dev3pack.xyz/leaderboard

🌍 **[Live App: sol-coffee1.vercel.app](https://sol-coffee1.vercel.app/)**
🔗 **Solana Devnet Program ID**: `BuVKg3vpXqEPWZYhyME26rzZn7T2wHpgdaYe4kmML3Ht`

[🇺🇸 English](#english) | [🇪🇸 Español](#español)

---

## 🇺🇸 English

### Overview
**Coffee Solana** is a decentralized platform designed to track and verify coffee prices and quality across the Universidad Central de Venezuela (UCV) campus. The system uses the Solana blockchain to ensure data immutability and applies advanced cryptographic techniques to prevent fraud, such as fake reviews or price manipulation.

### Core Features
- **On-Chain Geofencing**: Validates that reviews are submitted from within the UCV perimeter using the Haversine formula on-chain.
- **Ed25519 Introspection**: Requires a valid Oracle cryptographic signature before processing data, ensuring reviews are authorized.
- **Statistical Smoothing**: Implements Exponential Moving Average (EMA) for prices and Bayesian Rating for scores to filter out statistical anomalies.
- **Anti-Replay Protection**: Uses unique Program Derived Addresses (PDAs) per invoice to prevent duplicate review submissions.

### Architecture
1. **Solana Program (Rust/Anchor)**: The core trust layer. Handles all transaction processing, math, and data storage.
2. **Oracle API (Python/FastAPI)**: The bridge between the physical world and the blockchain. Verifies GPS coordinates and signs transactions.
3. **Frontend (HTML/JS/Leaflet)**: A responsive, dark-themed UI hosted on Vercel, integrating with Phantom Wallet for transaction signing.

---

## 🇪🇸 Español

### Descripción General
**Coffee Solana** es una plataforma descentralizada diseñada para rastrear y verificar los precios y la calidad del café en el campus de la Universidad Central de Venezuela (UCV). El sistema utiliza la blockchain de Solana para garantizar la inmutabilidad de los datos y aplica técnicas criptográficas avanzadas para prevenir fraudes.

### Características Principales
- **Geofencing On-Chain**: Valida que las reseñas se envíen desde dentro del perímetro de la UCV utilizando la fórmula de Haversine directamente en el contrato inteligente.
- **Introspección Ed25519**: Requiere una firma criptográfica válida del Oráculo antes de procesar los datos, asegurando que las reseñas estén autorizadas.
- **Suavizado Estadístico**: Implementa una Media Móvil Exponencial (EMA) para los precios y Rating Bayesiano para las calificaciones para filtrar anomalías.
- **Protección Anti-Replay**: Utiliza PDAs (Program Derived Addresses) únicos por factura para evitar que una misma compra se registre varias veces.

### Arquitectura
1. **Programa en Solana (Rust/Anchor)**: La capa principal de confianza. Maneja el procesamiento de transacciones, cálculos matemáticos y almacenamiento de datos.
2. **Oráculo API (Python/FastAPI)**: El puente entre el mundo físico y la blockchain. Verifica coordenadas GPS y firma transacciones.
3. **Frontend (HTML/JS/Leaflet)**: Una interfaz moderna en modo oscuro alojada en Vercel, integrada con Phantom Wallet para la firma de transacciones.
