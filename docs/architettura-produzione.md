# Architettura Completa di Produzione — Sistema Multi-Tenant Pizzerie & Asporto

> Documento di specifica tecnica per la versione commerciale del sistema (multi-pizzeria).
> Il prototipo attuale in `src/` è single-tenant e usa Upstash Redis per la demo. Questa specifica descrive la versione di produzione.

---

## 1. Stack Tecnico Commerciale & Sicurezza Informatica (GDPR)

- **Framework:** Next.js (App Router) + TypeScript + Tailwind CSS.
- **Hosting Commerciale (senza i limiti del piano Vercel Free):**
  - **Cloudflare Pages** (uso commerciale consentito), oppure
  - **VPS Europeo** (Hetzner / DigitalOcean, datacenter Germania/UE) gestito tramite **Coolify**.
- **Database & Autenticazione:** **Supabase** (datacenter Francoforte, UE — conforme GDPR).
- **Sicurezza Informatica:**
  - **Row Level Security (RLS):** isolamento rigoroso dei dati a livello di database per `tenant_id` (ogni pizzeria vede esclusivamente i propri ordini, menu e clienti).
  - **Crittografia:** password hashate (bcrypt/Argon2), comunicazioni HTTPS/TLS forzate, chiavi API isolate nelle variabili d'ambiente server.
  - **Rate Limiting & Validazione:** protezione contro spam/bot sui form di registrazione e ordine.
  - **Conformità GDPR:** informativa privacy del titolare (Titolare del Trattamento), checkbox consenso obbligatorio per l'esecuzione dell'ordine e checkbox separata facoltativa per comunicazioni promozionali/richiami.

---

## 2. Struttura Multi-Tenant & Ruoli Utente

Il sistema ha **4 ruoli**: `super_admin`, `restaurant_admin` (Banco/Ristorante), `rider`, `customer` (Cliente finale).

### A. Super-Admin (Pannello Gestione Agenzia — Riservato a te)

- Creazione di una nuova pizzeria (`tenant`) in 2 minuti:
  - slug URL (es. `o-piennolo`)
  - nome attività
  - indirizzo
  - colori brand
  - link diretto Google Recensioni
  - numero WhatsApp banco
- Generazione credenziali per **Banco/Titolare** e per uno o più **Rider**.
- Interruttore **Attivo / Sospeso** per bloccare l'accesso in caso di mancato pagamento del canone mensile.

### B. Lato Cliente Finale (Area Pubblica + Area Riservata)

1. **Menu & Carrello Asporto/Ritiro:**
   - Visualizzazione categorie, ingredienti, prezzi e segnalazione immediata prodotti esauriti.
   - Scelta modalità: **Consegna a domicilio** (con controllo ordine minimo e costo consegna) oppure **Ritiro in sede**.
   - **Selettore "Quando la vuoi" (Slot Settimanali):** scelta del giorno della settimana e della fascia oraria (es. blocchi da 15 minuti). Il sistema legge in tempo reale la capienza massima impostata dal titolare e **chiude automaticamente** gli slot pieni.
   - **Metodo di pagamento:** scelta obbligatoria tra *Contanti alla consegna*, *POS alla consegna* o *Pagamento al ritiro in sede* (prenotazione tavolo al ristorante predisposta a livello database ma disattivata in interfaccia per la Fase 1).
2. **Registrazione & Login Obbligatorio per Ordinare:**
   - Campi obbligatori: **Nome, Cognome, Numero di Telefono, Indirizzo completo (Via, Civico, Città), Email, Password** + spunte GDPR.
3. **Area Personale Cliente ("Il mio profilo"):**
   - **Tracking Live:** stato avanzamento ordine corrente (*1. Ordine confermato → 2. In preparazione / Forno → 3. Rider in consegna → 4. Consegnato*) con orario stimato.
   - **Storico Ordini:** elenco completo di tutti gli ordini passati con tasto **"Riordina con 1 clic"**.
   - **Recensione Google:** pulsante diretto per lasciare una recensione sul profilo Google dell'attività.

### C. Lato Ristorante / Banco (Accesso con credenziali dedicate)

1. **Cruscotto Giornaliero & Storico:**
   - Contatori in tempo reale:
     - **Ordini diretti di oggi**
     - **Incasso diretto di oggi (€)**
     - **Commissioni risparmiate rispetto alle app delivery**
   - **Archivio Storico:** ricerca e consultazione di tutti gli ordini passati (filtrabili per data, cliente, stato).
2. **Lavagna Live & Notifiche:**
   - Avviso sonoro persistente all'arrivo di un nuovo ordine dal sito finché non viene accettato.
   - Flusso stati con pulsanti rapidi: *Nuovo / Da accettare → In preparazione / Forno → Rider partito / In consegna → Consegnato dal rider*.
   - Invio automatico (o 1-tap) notifica WhatsApp al cliente alla partenza del rider e richiesta recensione Google a consegna completata.
3. **Gestione Capienza & Operatività:**
   - Tabella settimanale dove il proprietario imposta quante pizze massime accettare per ogni fascia oraria (es. max 15 pizze ogni 15 min il sabato sera, max 8 il martedì).
   - Tasto rapido **"Metti in pausa ordini online"** (per emergenze forno) e gestione disponibilità singole pizze/ingredienti.

### D. Lato Rider / Fattorino (Accesso mobile con credenziali dedicate)

- Interfaccia mobile essenziale: visualizza **solo** gli ordini pronti o assegnati alla consegna.
- Per ogni consegna:
  - Nome cliente
  - Telefono (tasto chiama rapido)
  - Indirizzo (tasto **"Apri su Google Maps"**)
  - Metodo di pagamento (es. *"Da incassare 22,50 € con POS"*)
- Pulsante grande **"Consegnato"**: aggiorna istantaneamente il tracking del cliente e chiude la comanda al banco.

---

## 3. Schema Database Relazionale (Supabase PostgreSQL)

Tabelle principali:

- `tenants`: id, name, slug, primary_color, delivery_fee, min_order, google_review_url, whatsapp_phone, is_active.
- `profiles`: id (legato a Supabase Auth), tenant_id, role (`super_admin`, `restaurant_admin`, `rider`, `customer`), first_name, last_name, phone, address, marketing_consent.
- `menu_items`: id, tenant_id, category, name, description, price, is_available.
- `slot_capacities`: id, tenant_id, day_of_week (0-6), time_slot (es. "20:00"), max_pizzas, is_closed.
- `orders`: id, tenant_id, customer_id, rider_id, order_code, delivery_type (`delivery` | `pickup`), scheduled_date, scheduled_slot, items_json, total_pizzas_count, subtotal, delivery_fee, total, payment_method, status (`pending`, `preparing`, `delivering`, `delivered`, `cancelled`), created_at.

### 3.1 Diagramma delle relazioni

```
tenants 1 ──< profiles
tenants 1 ──< menu_items
tenants 1 ──< slot_capacities
tenants 1 ──< orders >── 1 profiles (customer)
                      >── 0..1 profiles (rider)
profiles 1 (auth.users)
```

### 3.2 SQL completo (PostgreSQL / Supabase)

```sql
-- ============================================================
-- ESTENSIONI
-- ============================================================
create extension if not exists "pgcrypto";

-- ============================================================
-- TENANTS (una riga per ogni pizzeria)
-- ============================================================
create table public.tenants (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  slug              text not null unique,
  address           text,
  primary_color     text not null default '#c62828',
  delivery_fee      numeric(10,2) not null default 0 check (delivery_fee >= 0),
  min_order         numeric(10,2) not null default 0 check (min_order >= 0),
  google_review_url text,
  whatsapp_phone    text,
  online_orders_paused boolean not null default false,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- ============================================================
-- PROFILES (estende auth.users)
-- ============================================================
create type public.user_role as enum ('super_admin', 'restaurant_admin', 'rider', 'customer');

create table public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  tenant_id        uuid references public.tenants(id) on delete cascade,
  role             public.user_role not null default 'customer',
  first_name       text not null default '',
  last_name        text not null default '',
  phone            text,
  address          text,
  city             text,
  marketing_consent boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- super_admin non ha tenant; gli altri ruoli sì
  constraint profile_tenant_required check (
    (role = 'super_admin' and tenant_id is null)
    or (role <> 'super_admin' and tenant_id is not null)
  )
);

create index profiles_tenant_idx on public.profiles (tenant_id);

-- ============================================================
-- MENU ITEMS
-- ============================================================
create table public.menu_items (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  category     text not null,
  name         text not null,
  description  text,
  price        numeric(10,2) not null check (price >= 0),
  is_available boolean not null default true,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index menu_items_tenant_idx on public.menu_items (tenant_id, category);

-- ============================================================
-- SLOT CAPACITIES (capienza fasce orarie settimanali)
-- day_of_week: 0 = domenica ... 6 = sabato
-- time_slot: formato "HH:MM" (es. "20:00"), blocchi da 15 min
-- ============================================================
create table public.slot_capacities (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  day_of_week   smallint not null check (day_of_week between 0 and 6),
  time_slot     text not null check (time_slot ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  max_pizzas    int not null default 0 check (max_pizzas >= 0),
  is_closed     boolean not null default false,
  updated_at    timestamptz not null default now(),
  unique (tenant_id, day_of_week, time_slot)
);

create index slot_capacities_tenant_idx on public.slot_capacities (tenant_id, day_of_week);

-- ============================================================
-- ORDERS
-- ============================================================
create type public.delivery_type as enum ('delivery', 'pickup');
create type public.payment_method as enum ('cash_on_delivery', 'pos_on_delivery', 'pay_at_pickup');
create type public.order_status as enum ('pending', 'preparing', 'delivering', 'delivered', 'cancelled');

create table public.orders (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references public.tenants(id) on delete cascade,
  customer_id        uuid not null references public.profiles(id) on delete restrict,
  rider_id           uuid references public.profiles(id) on delete set null,
  order_code         text not null,
  delivery_type      public.delivery_type not null,
  scheduled_date     date not null,
  scheduled_slot     text not null check (scheduled_slot ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  items_json         jsonb not null default '[]'::jsonb,
  total_pizzas_count int not null default 0 check (total_pizzas_count >= 0),
  subtotal           numeric(10,2) not null default 0 check (subtotal >= 0),
  delivery_fee       numeric(10,2) not null default 0 check (delivery_fee >= 0),
  total              numeric(10,2) not null default 0 check (total >= 0),
  payment_method     public.payment_method not null,
  status             public.order_status not null default 'pending',
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (tenant_id, order_code)
);

create index orders_tenant_created_idx on public.orders (tenant_id, created_at desc);
create index orders_customer_idx on public.orders (customer_id, created_at desc);
create index orders_rider_idx on public.orders (rider_id) where rider_id is not null;
create index orders_slot_idx on public.orders (tenant_id, scheduled_date, scheduled_slot);

-- ============================================================
-- TABELLA PRENOTAZIONI TAVOLO (predisposta, disattivata in Fase 1)
-- ============================================================
create table public.table_reservations (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  customer_id    uuid not null references public.profiles(id) on delete cascade,
  reservation_date date not null,
  reservation_slot text not null,
  guests         int not null check (guests > 0),
  status         text not null default 'pending',
  created_at     timestamptz not null default now()
);

-- ============================================================
-- TRIGGER updated_at
-- ============================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger tenants_updated_at before update on public.tenants
  for each row execute function public.set_updated_at();
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger menu_items_updated_at before update on public.menu_items
  for each row execute function public.set_updated_at();
create trigger slot_capacities_updated_at before update on public.slot_capacities
  for each row execute function public.set_updated_at();
create trigger orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

-- ============================================================
-- FUNZIONI DI SUPPORTO PER RLS
-- ============================================================
create or replace function public.current_tenant_id()
returns uuid language sql stable security definer set search_path = public as $$
  select tenant_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_role_name()
returns public.user_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'super_admin'
  );
$$;

create or replace function public.is_tenant_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'restaurant_admin'
  );
$$;

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
alter table public.tenants            enable row level security;
alter table public.profiles           enable row level security;
alter table public.menu_items         enable row level security;
alter table public.slot_capacities    enable row level security;
alter table public.orders             enable row level security;
alter table public.table_reservations enable row level security;

-- ---------- tenants ----------
create policy "super_admin_all_tenants" on public.tenants
  for all using (public.is_super_admin()) with check (public.is_super_admin());

create policy "tenant_read_own" on public.tenants
  for select using (id = public.current_tenant_id());

create policy "tenant_admin_update_own" on public.tenants
  for update using (id = public.current_tenant_id() and public.is_tenant_admin())
  with check (id = public.current_tenant_id() and public.is_tenant_admin());

-- Lettura pubblica per le pagine menu (solo tenant attivi, senza dati sensibili)
create policy "public_read_active_tenant" on public.tenants
  for select using (is_active = true);

-- ---------- profiles ----------
create policy "super_admin_all_profiles" on public.profiles
  for all using (public.is_super_admin()) with check (public.is_super_admin());

create policy "profile_self_read" on public.profiles
  for select using (id = auth.uid());

create policy "profile_self_update" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

create policy "profile_self_insert" on public.profiles
  for insert with check (id = auth.uid());

create policy "tenant_admin_read_tenant_profiles" on public.profiles
  for select using (tenant_id = public.current_tenant_id() and public.is_tenant_admin());

create policy "tenant_admin_manage_riders" on public.profiles
  for insert with check (
    tenant_id = public.current_tenant_id()
    and public.is_tenant_admin()
    and role = 'rider'
  );

-- ---------- menu_items ----------
create policy "public_read_menu" on public.menu_items
  for select using (true);

create policy "tenant_admin_manage_menu" on public.menu_items
  for all using (tenant_id = public.current_tenant_id() and public.is_tenant_admin())
  with check (tenant_id = public.current_tenant_id() and public.is_tenant_admin());

-- ---------- slot_capacities ----------
create policy "public_read_slots" on public.slot_capacities
  for select using (true);

create policy "tenant_admin_manage_slots" on public.slot_capacities
  for all using (tenant_id = public.current_tenant_id() and public.is_tenant_admin())
  with check (tenant_id = public.current_tenant_id() and public.is_tenant_admin());

-- ---------- orders ----------
create policy "super_admin_all_orders" on public.orders
  for all using (public.is_super_admin()) with check (public.is_super_admin());

create policy "customer_read_own_orders" on public.orders
  for select using (customer_id = auth.uid());

create policy "customer_insert_own_orders" on public.orders
  for insert with check (
    customer_id = auth.uid()
    and tenant_id = public.current_tenant_id()
    and status = 'pending'
  );

create policy "tenant_admin_manage_orders" on public.orders
  for all using (tenant_id = public.current_tenant_id() and public.is_tenant_admin())
  with check (tenant_id = public.current_tenant_id() and public.is_tenant_admin());

create policy "rider_read_assigned_orders" on public.orders
  for select using (
    tenant_id = public.current_tenant_id()
    and public.current_role_name() = 'rider'
    and (rider_id = auth.uid() or status in ('preparing', 'delivering'))
  );

create policy "rider_update_assigned_orders" on public.orders
  for update using (
    tenant_id = public.current_tenant_id()
    and public.current_role_name() = 'rider'
    and rider_id = auth.uid()
  )
  with check (
    tenant_id = public.current_tenant_id()
    and public.current_role_name() = 'rider'
    and rider_id = auth.uid()
  );

-- ---------- table_reservations ----------
create policy "super_admin_all_reservations" on public.table_reservations
  for all using (public.is_super_admin()) with check (public.is_super_admin());

create policy "customer_manage_own_reservations" on public.table_reservations
  for all using (customer_id = auth.uid()) with check (customer_id = auth.uid());

create policy "tenant_admin_manage_reservations" on public.table_reservations
  for all using (tenant_id = public.current_tenant_id() and public.is_tenant_admin())
  with check (tenant_id = public.current_tenant_id() and public.is_tenant_admin());

-- ============================================================
-- TRIGGER: crea automaticamente il profilo dopo la registrazione
-- (i dati extra vengono passati in raw_user_meta_data)
-- ============================================================
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, tenant_id, role, first_name, last_name, phone, address, city, marketing_consent)
  values (
    new.id,
    (new.raw_user_meta_data ->> 'tenant_id')::uuid,
    coalesce((new.raw_user_meta_data ->> 'role')::public.user_role, 'customer'),
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', ''),
    new.raw_user_meta_data ->> 'phone',
    new.raw_user_meta_data ->> 'address',
    new.raw_user_meta_data ->> 'city',
    coalesce((new.raw_user_meta_data ->> 'marketing_consent')::boolean, false)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- VISTA: capienza residua per slot (usata dal selettore "Quando la vuoi")
-- ============================================================
create or replace view public.slot_availability as
select
  sc.tenant_id,
  sc.day_of_week,
  sc.time_slot,
  sc.max_pizzas,
  sc.is_closed,
  coalesce(sum(o.total_pizzas_count), 0) as booked_pizzas,
  case
    when sc.is_closed then 0
    else greatest(sc.max_pizzas - coalesce(sum(o.total_pizzas_count), 0), 0)
  end as remaining_pizzas
from public.slot_capacities sc
left join public.orders o
  on o.tenant_id = sc.tenant_id
  and extract(dow from o.scheduled_date)::smallint = sc.day_of_week
  and o.scheduled_slot = sc.time_slot
  and o.status <> 'cancelled'
  and o.scheduled_date >= current_date
group by sc.tenant_id, sc.day_of_week, sc.time_slot, sc.max_pizzas, sc.is_closed;
```

### 3.3 Note operative sullo schema

- **Isolamento multi-tenant:** tutte le tabelle di dati hanno `tenant_id` e policy RLS basate su `current_tenant_id()`. Il `super_admin` bypassa il filtro; gli altri ruoli vedono solo il proprio tenant.
- **Cliente finale:** può leggere solo i propri ordini e inserirne di nuovi solo con stato `pending` e per il proprio tenant.
- **Rider:** vede gli ordini del proprio tenant in stato `preparing`/`delivering` o a lui assegnati, e può aggiornare solo gli ordini a lui assegnati.
- **Banco/Titolare:** gestisce menu, slot, ordini e rider del proprio tenant.
- **Capienza slot:** `slot_availability` somma `total_pizzas_count` degli ordini non cancellati e restituisce `remaining_pizzas`; il frontend chiude automaticamente gli slot con `remaining_pizzas = 0`.
- **GDPR:** consenso obbligatorio all'esecuzione dell'ordine gestito nel flusso di registrazione/checkout (non memorizzato come flag separato oltre a `marketing_consent`, che è facoltativo). I dati personali risiedono in Supabase regione UE (Francoforte).
- **Prenotazione tavolo:** tabella `table_reservations` pronta, ma disattivata nell'interfaccia in Fase 1.
