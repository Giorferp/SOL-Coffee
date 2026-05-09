# Análisis del Proyecto: Coffee Solana

## Descripción General
**Coffee Solana** es una plataforma descentralizada diseñada para rastrear y verificar los precios y la calidad del café en el campus de la Universidad Central de Venezuela (UCV). El sistema utiliza la blockchain de Solana para garantizar la inmutabilidad de los datos y aplica técnicas criptográficas avanzadas para prevenir fraudes, como reseñas falsas o manipulación de precios.

---

## Componentes del Sistema

### 1. Programa On-Chain (Smart Contract - Rust/Anchor)
Es el núcleo de confianza del sistema. Reside en la blockchain y procesa todas las transacciones.
- **`initialize_shop`**: Registra locales comerciales verificando que sus coordenadas estén dentro del perímetro de la UCV.
- **`add_review`**: Registra una nueva reseña (precio y calificación).
    - **Geofencing**: Valida mediante la fórmula de Haversine que el usuario está físicamente cerca del local.
    - **Introspección Ed25519**: Verifica que la transacción incluya una firma válida del oráculo/autoridad antes de procesar los datos.
    - **Cálculo Estadístico**: Implementa una Media Móvil Exponencial (EMA) para el precio y un Rating Bayesiano para las calificaciones, suavizando anomalías.
    - **Protección Anti-Replay**: Utiliza PDAs (Program Derived Addresses) únicos por factura para evitar que una misma compra se registre varias veces.

### 2. Oráculo / API de Autorización (Python/FastAPI)
Actúa como un puente de confianza entre el mundo físico y la blockchain.
- **Validación de Proximidad**: Recibe las coordenadas GPS del usuario y las compara con la ubicación oficial del local.
- **Firma Criptográfica**: Si el usuario está en el local, genera una firma Ed25519 sobre el `invoice_id`, el precio y la calificación. Esta firma es requerida por el contrato inteligente para autorizar la transacción.

### 3. Script de Simulación y Análisis (Python/NumPy)
Herramienta de prueba y validación de la lógica económica del sistema.
- **Modelado Estocástico**: Genera datos aleatorios siguiendo distribuciones normales para simular el comportamiento real de precios y reseñas.
- **Validación de Convergencia**: Compara los resultados calculados on-chain con las expectativas estadísticas para asegurar que los algoritmos de EMA y Rating Bayesiano funcionan correctamente.
- **Simulación de Ataques**: Intenta enviar reseñas con coordenadas falsas para verificar que el sistema de seguridad las rechace automáticamente.

---

## Flujo de Interacción

```mermaid
sequenceDiagram
    participant U as Usuario (App Móvil)
    participant O as Oráculo (API)
    participant S as Solana Blockchain
    participant P as Programa Coffee Solana

    U->>O: Enviar reseña (Precio, Rating, GPS)
    Note over O: Valida distancia < 50m
    O-->>U: Retorna Firma Ed25519 (Autorización)
    
    U->>S: Transacción Atómica
    Note right of S: 1. Inst. Ed25519 (Verifica Firma)<br/>2. Inst. add_review (Lógica App)
    
    S->>P: Ejecutar add_review
    P->>P: Verificar Introspección (¿Viene firmada?)
    P->>P: Validar Geofencing On-chain
    P->>P: Actualizar EMA y Rating Bayesiano
    P-->>S: Registro Exitoso
    S-->>U: Confirmación Final
```

---

## Glosario Técnico
- **Introspección**: Técnica en Solana donde un programa examina otras instrucciones dentro de la misma transacción para validar condiciones (ej. verificar firmas).
- **EMA (Exponential Moving Average)**: Filtro estadístico que da más peso a los datos recientes, ideal para seguir la inflación de precios.
- **PDA (Program Derived Address)**: Cuentas sin clave privada controladas exclusivamente por el programa para almacenar estados (como estadísticas de locales).
- **Fórmula de Haversine**: Ecuación matemática para calcular la distancia entre dos puntos en una esfera (la Tierra) usando latitud y longitud.
