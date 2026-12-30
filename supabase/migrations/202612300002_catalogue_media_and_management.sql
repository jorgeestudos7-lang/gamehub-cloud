alter table public.games
  add column if not exists genre text,
  add column if not exists platform text,
  add column if not exists image_url text,
  add column if not exists image_alt text,
  add column if not exists image_source_url text,
  add column if not exists image_credit text,
  add column if not exists published boolean not null default false,
  add column if not exists sort_order integer not null default 100,
  add column if not exists updated_at timestamptz not null default now();

alter table public.games
  drop constraint if exists games_image_url_https_check,
  add constraint games_image_url_https_check check (image_url is null or image_url ~ '^https://[^[:space:]]+$'),
  drop constraint if exists games_image_source_url_https_check,
  add constraint games_image_source_url_https_check check (image_source_url is null or image_source_url ~ '^https://[^[:space:]]+$');

drop policy if exists "games_read_enabled" on public.games;
drop policy if exists "games_read_published_or_admin" on public.games;
drop policy if exists "games_admin_insert" on public.games;
drop policy if exists "games_admin_update" on public.games;
drop policy if exists "games_admin_delete" on public.games;

create policy "games_read_published_or_admin" on public.games
  for select to anon, authenticated
  using (published = true or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy "games_admin_insert" on public.games
  for insert to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy "games_admin_update" on public.games
  for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy "games_admin_delete" on public.games
  for delete to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

grant select on public.games to anon, authenticated;
grant insert, update, delete on public.games to authenticated;

insert into public.games
  (slug,title,description,genre,platform,image_url,image_alt,image_source_url,image_credit,enabled,published,sort_order)
values
('cyberpunk-2077','Cyberpunk 2077','Explore Night City em uma aventura futurista de mundo aberto.','AÇÃO • RPG','PC • NIGHT CITY','https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/e9047d8ec47ae3d94bb8b464fb0fc9e9972b4ac7/header.jpg?t=1794474878','Arte oficial de Cyberpunk 2077 com personagem em destaque sobre fundo amarelo neon.','https://store.steampowered.com/app/1091500/Cyberpunk_2077/','Imagem de divulgação exibida na página do jogo na Steam.',false,true,10),
('forza-horizon-5','Forza Horizon 5','Corra por paisagens vibrantes e estradas do México.','CORRIDA • MUNDO ABERTO','PC • MÉXICO','https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1551360/header.jpg?t=1788546569','Carro esportivo vermelho em estrada tropical de Forza Horizon 5.','https://store.steampowered.com/app/1551360/Forza_Horizon_5/','Imagem de divulgação exibida na página do jogo na Steam.',false,true,20),
('minecraft','Minecraft','Construa, explore e crie seu próprio mundo bloco a bloco.','SANDBOX • CRIATIVIDADE','PC • JAVA / BEDROCK','https://cdn.mos.cms.futurecdn.net/v2/t%3A0%2Cl%3A448%2Ccw%3A1152%2Cch%3A1152%2Cq%3A80%2Cw%3A1152/rpPGiw7RjFaeJCCDBC4Bna.jpg','Arte de Minecraft com Steve, Alex e criaturas em uma paisagem de blocos.','https://www.minecraft.net/en-us/article/key-art-update','Mojang Studios; imagem pública hospedada pela Future/Windows Central',false,true,30),
('elden-ring','Elden Ring','Descubra um vasto mundo de fantasia sombria e desafios épicos.','AÇÃO • FANTASIA','PC • THE LANDS BETWEEN','https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg?t=1790290043','Arte de Elden Ring com o símbolo dourado brilhando em um cenário sombrio.','https://store.steampowered.com/app/1245620/ELDEN_RING/','Imagem de divulgação exibida na página do jogo na Steam.',false,true,40),
('fortnite','Fortnite','Entre na batalha, explore experiências e jogue com amigos.','BATTLE ROYALE','PC • ONLINE','https://cdn2.unrealengine.com/links-admin-FNBR_0308_Winterfest_2026_BR_DiscoverTile_480x270-d13d97e5.jpg','Imagem oficial de Fortnite Battle Royale durante o evento Winterfest.','https://www.fortnite.com/','Imagem de divulgação publicada no site oficial de Fortnite/Epic Games.',false,true,50),
('red-dead-redemption-2','Red Dead Redemption 2','Uma jornada pelo Velho Oeste em um mundo aberto cinematográfico.','AVENTURA • WESTERN','PC • THE FRONTIER','https://images.igdb.com/igdb/image/upload/t_original/ar3qms.jpg','Arte de Red Dead Redemption II com o título e silhuetas da gangue diante de um pôr do sol.','https://www.igdb.com/games/red-dead-redemption-2/presskit','Rockstar Games; arte de divulgação apresentada no press kit IGDB',false,true,60)
on conflict (slug) do update set
  description=coalesce(public.games.description,excluded.description),
  genre=coalesce(public.games.genre,excluded.genre),
  platform=coalesce(public.games.platform,excluded.platform),
  image_url=coalesce(public.games.image_url,excluded.image_url),
  image_alt=coalesce(public.games.image_alt,excluded.image_alt),
  image_source_url=coalesce(public.games.image_source_url,excluded.image_source_url),
  image_credit=coalesce(public.games.image_credit,excluded.image_credit),
  published=public.games.published or excluded.published,
  sort_order=case when public.games.sort_order=100 then excluded.sort_order else public.games.sort_order end,
  updated_at=now();
