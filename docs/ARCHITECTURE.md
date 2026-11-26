# Kiến trúc

Tài liệu ngắn về cách tổ chức code trong `src/`: luồng dữ liệu, kiểu dữ liệu chung, quy tắc giữa các tầng và
hợp đồng của từng giai đoạn phát triển (Phase 1 đến 6).

## Luồng dữ liệu mỗi khung hình

```
 Bàn phím, chuột, (sau này: cảm ứng, tay cầm, mạng)
        |
        v
 input/  InputSource.contribute()  ->  InputMixer.sample()  ->  InputCommand
        |                                                     (một lệnh cho mỗi PlayerId)
        v
 game/   FixedStepClock.advance(dt) cho ra N bước (60 Hz, tối đa 5 bước bù)
        |
        |  lặp N lần:
        v
 sim/    World.step(commands)  ->  World.drainEvents()  ->  SimEvent[]
        |                                                        |
        |                                                        v
        |                                         SimEventBus.dispatch()
        |                                          |        |        |
        |                                       render    vfx    audio, ui
        v
 render/ Renderer.renderFrame(clock.alpha, dt)
         đọc World (chỉ đọc), nội suy prev -> hiện tại theo alpha, camera bám, vẽ
```

Khi co-op (Phase 5), `net/` thay chỗ cho input của người chơi ở máy khác: máy chủ phòng nhận
`InputCommand` qua mạng, chạy `World.step`, gửi `WorldSnapshot` về. Máy khách nạp snapshot và nội suy.

## Kiểu dữ liệu chung

| Kiểu | File | Ghi chú |
|---|---|---|
| `InputCommand`, `Button`, `PlayerId`, `sanitizeCommand` | `src/sim/core/input.ts` | Lệnh một bước của một người chơi. move và aim trên XZ thế giới, nút dạng cờ bit |
| `Entity`, `PlayerEntity`, `EnemyEntity`, `ProjectileEntity`, `EntityId`, `Team` | `src/sim/core/entity.ts` | Hướng nhìn là vector đơn vị (fx, fz), không phải góc |
| `SimEvent` (`spawn`, `despawn`, `hit`, `death`, `skillStart`), `SimEventBus`, `SimEventOf<T>` | `src/sim/core/events.ts` | Union mở rộng được, cách thêm ghi trong file |
| `World`, `WorldOptions`, `CommandFrame`, `ProjectileSpawn` | `src/sim/core/world.ts` | Trạng thái sim, bước cố định |
| `WorldSnapshot`, `snapshotWorld`, `applySnapshot`, `restoreWorld` | `src/sim/core/snapshot.ts` | Object thuần để gửi mạng, lưu replay |
| `FixedStepClock`, `SIM_HZ`, `SIM_DT` | `src/sim/core/fixedStep.ts`, `constants.ts` | |
| `Rng` | `src/sim/core/rng.ts` | mulberry32, trạng thái một số nguyên |
| `SpatialGrid`, `circlesOverlap`, `separateCircles` | `src/sim/core/spatialGrid.ts`, `collision.ts` | Va chạm tròn trên XZ |
| `InputSource`, `InputContext`, `GroundPoint` | `src/input/types.ts` | Giao diện để cắm nguồn input mới |
| `SimReadView` | `src/render/entityViews.ts` | Phần sim mà render được đọc |
| `HeroStats`, `EnemyStats`, `ArenaConfig` | `src/data/*.ts` | Chỉ số |

Quy ước tọa độ: Y hướng lên, sim chỉ dùng X và Z. Hướng (fx, fz) = (0, 1) là nhìn về +Z, khớp với
`rotation.y = atan2(fx, fz)` của Babylon. Camera mặc định đặt "lên trên màn hình" là +Z.

## Quy tắc viết code

1. `src/sim/` và `src/data/` không import Babylon, không dùng DOM, không import `render`, `vfx`,
   `audio`, `ui`, `input`, `net`, `meta`, `game`, `debug`. Được canh bằng `tsconfig.sim.json`
   (không có lib DOM) và test `src/sim/boundaries.test.ts`.
2. Trong sim không dùng `Math.random`, `Date.now`, `performance`. Ngẫu nhiên đi qua `world.rng`,
   thời gian tính bằng tick (`secondsToTicks`). Vòng lặp duyệt thực thể theo thứ tự id.
   Hạn chế hàm lượng giác trong sim (kết quả có thể lệch giữa các trình duyệt).
3. Thứ gì nhìn thấy, nghe thấy đều phát sinh từ `SimEvent`. Render, vfx, audio không ghi vào sim.
   Cần thông tin mới thì thêm sự kiện mới vào union, không đọc lén trạng thái nội bộ.
4. Mọi chỉ số chơi (máu, tốc độ, sát thương, thời gian đòn, bán kính) nằm trong `src/data`.
   Tham số trình bày (camera, màu tạm) nằm trong tầng tương ứng.
5. Mỗi file dưới khoảng 500 dòng. Tách module sớm.
6. Import Babylon theo đường dẫn module (`@babylonjs/core/Meshes/Builders/boxBuilder`),
   không import cả gói `@babylonjs/core`. Kiểm tra API thật trong `node_modules/@babylonjs/core`
   (các file `.pure.d.ts`) trước khi dùng. Nạp model GLB: loader đã đăng ký sẵn trong
   `src/render/loaders.ts`, dùng `LoadAssetContainerAsync` từ `@babylonjs/core/Loading/sceneLoader`.
7. Đổi kiểu dữ liệu chung ở bảng trên là đổi hợp đồng giữa các tầng: sửa mọi nơi dùng và cập nhật tài liệu này.
8. Trước khi bàn giao: `npm run typecheck`, `npm test`, `npm run build` đều phải qua.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy bản dev. `?seed=123` cố định bố cục. `window.__nst` có sẵn ở bản dev |
| `npm run dev:lan` | Bản dev HTTPS tự ký trên cả mạng LAN, cổng 5182, để thử co-op bằng điện thoại cùng Wi-Fi (camera quét QR chỉ chạy trên https) |
| `npm run build` | Typecheck rồi build ra `dist/`. Thêm `?debug` vào URL để có `window.__nst` ở bản build |
| `npm run preview` | Phục vụ thư mục `dist/` |
| `npm run typecheck` | `tsc` cho toàn bộ và riêng sim không DOM |
| `npm test` | vitest, chạy bằng Node |

## Phase 1: hợp đồng giữa các tầng

Kiểu dữ liệu là nguồn chuẩn, đọc trực tiếp trong code:

| Thứ | File |
|---|---|
| Trường chiến đấu của `PlayerEntity`, `EnemyEntity`, `ProjectileEntity`, `PlayerAction`, `EnemyState` | `src/sim/core/entity.ts` |
| Sự kiện mới: `actionStart`, `swing`, `telegraph`, `blink`, `mark`, `armorBreak`, `combo`, `eclipse`, `wave`, `arenaClear`, `hit` mở rộng, `HitShape` | `src/sim/core/events.ts` |
| `MoveDef`, `MoveId`, `MOVES`, `PROJECTILES`, `COMBAT` (sim đọc mỗi tick, sửa trực tiếp được) | `src/data/moves.ts` |
| `PresentationContext`, `SimView`, `ViewApi`, `PresentationModule` | `src/game/context.ts` |
| Điểm vào: `createFx`, `createAudio`, `createHud`, `TouchSource`, `createTuningPanel` | `src/vfx/index.ts`, `src/audio/index.ts`, `src/ui/index.ts`, `src/input/touch.ts`, `src/debug/tuningPanel.ts` |
| Ghép nối | `src/game/game.ts`, `src/main.ts` |

Quy ước:

- Loại quái (archetype): `swarm` (bầy đàn cận chiến), `shooter` (bắn xa), `charger` (xông thẳng), `elite` (tinh anh có giáp), `dummy` (bù nhìn).
- Khóa đòn người chơi (`MoveId`): `atk1` đến `atk4`, `dash`, `crescent` (skill1), `pursuit` (skill2), `whirl` (skill3), `eclipse` (bật chiêu cuối), `eclipseFinisher` (nhát kết).
- Dừng hình làm trong sim, riêng từng thực thể (`hitstopTicks`). Render dừng animation của thực thể đó khi `hitstopTicks > 0`.
- Quái chết: sim phát `hit` (killed = true), `death`, rồi `despawn` reason `killed` trong cùng tick. Render giữ xác để diễn rồi tự hủy.
- Người chơi chết: `action = "dead"`, không despawn. `restartTrial` dựng lại sân.
- Render tự suy ra animation từ `action`, `moveId`, `actionSeq`, vận tốc (người chơi) và `state`, `stateSeq` (quái). Không cần sự kiện riêng.
- Model quái: `public/assets/enemies/manifest.json`, dạng
  `{ "version": 1, "archetypes": { "swarm": { "file": "x.glb", "scale": 1, "yawOffsetDeg": 0, "height": 1.4, "clips": { "idle": "...", "move": "...", "windup": "...", "strike": "...", "recover": "...", "stagger": "...", "death": "...", "spawn": "..." } } } }`.
  Thiếu file hay thiếu mục thì render dùng hình tạm.
- Công cụ thử: `world.cheats = { godMode, noCooldown, infiniteGauge }`, `world.director` (đợt quái: `paused`, `skipWave()`), `world.spawnEnemy(...)`, `game.timeScale`.

## Phase 2: lượt chơi hoàn chỉnh

Một lượt chơi (run) là một stage 10 phòng chạy trên CÙNG một World: dọn phòng, chọn 1 trong 3 phần thưởng,
cửa mở ở mép +Z, bước vào cửa thì sang phòng kế (sân đổi cỡ, người chơi về mép -Z). Phòng 5 và 9 là tinh anh
(phần thưởng lên 2 cấp một lần), phòng 10 là boss Mộc Ma hai giai đoạn. Hạ boss thì chấm sao, gục thì thua.

Nguồn chuẩn, đọc trực tiếp trong code:

| Thứ | File |
|---|---|
| Phần thưởng, `PlayerMods`, `computeMods`, `ORBS`, `REWARD_TUNING` | `src/data/rewards.ts` |
| `StageConfig`, `RoomSpec`, `TRAITS`, `SPAWN_COST`, `ROOM_TUNING`, `STAGE_1_1` | `src/data/stages.ts` |
| `RunState`, `RunPhase`, `RewardChoice`, `RunStats` | `src/sim/run/runState.ts` |
| `RunDirector` (world.run): `start`, `update`, `skipRoom`, `grantReward`, `state` | `src/sim/run/run.ts` |
| `Hazard`, `addHazard`, `updateHazards`, `clearHazards` (world.hazards) | `src/sim/run/hazards.ts` |
| `applySlow`, `applyPoison`, `updateEnemyStatus`, `enemySpeedMul` | `src/sim/combat/status.ts` |
| `updateOrbs` | `src/sim/combat/orbs.ts` |
| Sự kiện mới: `runStart`, `roomEnter`, `roomClear`, `rewardOffer`, `rewardPicked`, `doorOpen`, `hazard`, `status`, `heal`, `chain`, `bossPhase`, `runEnd` | `src/sim/core/events.ts` |
| Trường mới: `PlayerEntity.mods`, `orbAngle`; `EnemyEntity.slowTicks`, `slowAmount`, `poison*`, `orbCdTicks`, `bossPhase`, `aiCounter` | `src/sim/core/entity.ts` |
| `InputCommand.choice` (1 đến 3 là chọn phần thưởng) | `src/sim/core/input.ts` |
| `SimView.run`, `SimView.arenaHalfSize`, `PresentationContext.actions` (`chooseReward`, `restartRun`) | `src/game/context.ts` |
| `setupRun`, `restartRun`, `worldOptionsForStage` | `src/sim/core/scenario.ts` |

Quy ước Phase 2:

- `world.run.state.phase`: `idle` (sân thử Phase 1, mở bằng `?trial`), `fighting`, `reward`, `door`, `victory`, `defeat`.
- Thứ tự sự kiện một phòng: `roomEnter`, các `wave`, `roomClear`, (hồi máu `heal`), `rewardOffer`, `rewardPicked`,
  `doorOpen`, rồi `roomEnter` của phòng kế. Phòng boss: `roomEnter`, `wave`, `bossPhase` (phase 2), `roomClear`, `runEnd`.
  Trong lượt chơi KHÔNG phát `arenaClear` (chỉ sân thử mới phát).
- Phần thưởng tới sim qua `InputCommand.choice`. Ui gọi `ctx.actions.chooseReward(index)`.
- Sát thương người chơi gây ra nhân `mods.damageMul`. Sát thương quái gây ra nhân `run.state.enemyDamageMul`
  rồi nhân `mods.damageTakenMul`. Máu quái nhân `run.state.enemyHpMul` lúc sinh (World.spawnEnemy đã làm).
- Vòng nguyên tố trúng quái phát `hit` với `moveId` là `orb_fire`, `orb_ice`, `orb_lightning`, `orb_poison`, `orb_shadow`.
  Độc rút máu phát `hit` với `moveId` `poison` (weight 0, không dừng hình, không đẩy lùi).
  Phân thân nổ là bẫy kind `afterimage`, `hit.moveId` là `afterimage`.
- Loại quái mới: `boss` (Mộc Ma). Đạn mới: `finisherWave` (người chơi), `thorn` (boss).
- Vị trí cầu nguyên tố thứ i trong n cầu: góc `orbAngle + i * 2π / n`, bán kính `REWARD_TUNING.orbOrbitRadius`,
  tâm là người chơi: `x + sin(góc) * r`, `z + cos(góc) * r`.
- Cửa: `run.state.doorX`, `doorZ` (mép +Z của phòng). Chỉ có nghĩa khi phase là `door`.

## Phase 3: ngoài trận

Game mở vào trại lửa (sảnh chính). Từ trại: xem và nâng trang bị, cây Nguyệt Ấn, chọn ải rồi xuất chinh,
cài đặt. Hết lượt chơi thì nhận vàng, mảnh ấn, tinh thể, trang bị rồi về trại. Mọi thứ lưu trong một file
lưu (IndexedDB), xuất và nhập được bằng chuỗi.

Nguồn chuẩn, đọc trực tiếp trong code:

| Thứ | File |
|---|---|
| `StatKey`, `StatSheet`, `MetaBonus`, `sheetToBonus`, `sheetPower` | `src/data/metaStats.ts` |
| Trang bị: `EQUIP_LIST`, `RARITY`, `SUB_STATS`, `ItemInstance`, `EQUIP_TUNING`, `DROP_TABLE` | `src/data/equipment.ts` |
| Cây Nguyệt Ấn: `SIGIL_NODES`, `BRANCH_INFO`, `sigilLevelCost` | `src/data/sigils.ts` |
| Chapter, quà mốc sao, `ECONOMY` | `src/data/chapters.ts` |
| Stage `1-1`, `1-2`, `1-3`, `baseHpMul`, `baseDamageMul`, `dropTier` | `src/data/stages.ts` |
| `SaveData`, `Settings`, `RunLoot`, `MetaApi`, `SaveStorage` | `src/meta/types.ts` |
| `createMeta`, `browserStorage`, `memoryStorage` và phần cài | `src/meta/**` |
| `AppMode`, `AppState`, `GameActions.startRun`, `returnToCamp`, `StageControl`, `ctx.meta`, `ctx.app` | `src/game/context.ts` |
| Luồng màn: trại lửa, lượt chơi, ghi kết quả | `src/game/game.ts` |
| `t`, `tData`, `registerStrings`, `setLang`, `onLangChange` | `src/ui/i18n.ts` |
| `CampScreen`, `CampScreenDeps`, `CampScreenFactory` | `src/ui/camp/types.ts` |

Quy ước Phase 3:

- `ctx.app.mode`: `loading`, `camp` (trại lửa: world chỉ có nhân vật đứng yên, `run.state.phase` là `idle`), `run`.
  `?trial` vẫn là sân thử Phase 1, `?run` vào thẳng lượt chơi bỏ qua trại lửa.
- Thưởng ngoài trận vào sim qua `PlayerSlot.bonus` (`MetaBonus`), sim dùng làm giá trị khởi đầu của `PlayerMods`.
- Khi `runEnd` phát, game gọi `meta.applyRunResult(...)` ngay và đặt `ctx.app.lastLoot`. Màn kết quả đọc số đó.
- Chỉ số ngoài trận cộng dồn theo `StatKey` (khóa đuôi `Pct` là phần trăm). Đồ: chỉ số chính
  `(base + perLevel * (level - 1)) * statMul`, chỉ số phụ cố định lúc rơi.
- Chữ trên ui đi qua `t("khóa")`. Tên trong `src/data` là tiếng Việt, bản dịch lấy bằng `tData`.
- Mọi thay đổi file lưu đi qua `MetaApi`, ui nghe `meta.onChange` để vẽ lại.

## Phase 4: nội dung và cốt truyện

Ba chapter (Rừng Rễ Đen, Hang Tinh Thể, Thành Chìm), mỗi chapter ba ải, 5 loại quái thường, 1 tinh anh, 1 boss,
một bộ môi trường riêng. Ngoài trận thêm rương trang bị, Codex, mảnh ký ức, tranh truyện, ba nhân vật phụ có thoại, nhạc nền.

Nguồn chuẩn, đọc trực tiếp trong code:

| Thứ | File |
|---|---|
| Chapter, `theme`, `chapterOfStage`, kinh tế | `src/data/chapters.ts` |
| Ải 1-1 đến 3-3, `chapterStage`, trait mới, `SPAWN_COST` | `src/data/stages.ts` |
| Quái: trường mới của `EnemyAttack` (`projectileCount`, `spreadDeg`, `hazard`, `leap`, `selfDestruct`, `blink`, `repeat`, `special`), `frontGuard`, `deathBurst`, ai `caster`, `exploder`, `leaper` | `src/data/enemies.ts` |
| Hiệu ứng đòn (đạn xòe, bẫy theo đòn, nhảy vồ, dịch chuyển, tự hủy), boss chạy bằng dữ liệu | `src/sim/enemy/attackEffects.ts`, `boss.ts` |
| Tên, mô tả, mẹo của quái, `enemyName` | `src/data/codex.ts` |
| Mảnh ký ức và luật mở | `src/data/memories.ts` |
| Tranh truyện, nhân vật phụ, thoại | `src/data/story.ts` |
| Rương | `src/data/chests.ts`, `src/meta/chest.ts` |
| File lưu bản 2 (`codex`, `chest`, `seen`), `openChest`, `enemyKills`, `itemSeen`, `memoryUnlocked`, `seen`, `markSeen` | `src/meta/types.ts`, `src/meta/**` |
| Bộ môi trường theo chapter, `Renderer.prepareStage`, `loadEnemies`, `campScene` | `src/render/arena/**`, `src/render/renderer.ts` |
| Trại lửa bằng model thật, nhân vật phụ, `focusNpc`, `npcScreenPos` | `src/render/camp/**` |
| Model quái, `tone` theo chapter, nạp theo nhu cầu (`EnemyAssets.ensure`) | `tools/enemies/**`, `src/render/enemies/**` |
| Rương, Codex, tranh truyện, thoại, chọn ải ba chapter | `src/ui/camp/{chest,codex,npc,stages}.ts`, `src/ui/story/**` |
| Nhạc nền, `playUi` | `src/audio/music.ts`, `src/audio/index.ts` |
| Bẫy và đạn mới bằng texture ảnh | `src/vfx/{rampSprites,hazardKinds}.ts` |
| Mô phỏng cân bằng cả chiến dịch | `tools/balance/campaign.sim.ts` |

Quy ước Phase 4:

- Quái mới không có AI riêng, mọi hành vi khai bằng dữ liệu trong `ENEMIES`. Boss nhận theo `ai: "boss"`, không theo tên archetype.
- Nhảy vồ: telegraph có `attached = false` đặt tại điểm rơi, `ticks` tính tới lúc chạm đất. Swing phát lúc chạm đất.
- Khiên trước mặt (`frontGuard`) chặn đòn thì `HitEvent.armored = true` và hướng đẩy bằng 0. Quái tự hủy có `death.killerId = null`.
- Dọn xong phòng thì mọi bẫy còn treo bị xóa (xác nổ không gây sát thương lúc chọn phần thưởng).
- `Game.startRun` chờ `renderer.prepareStage(stageId)` (bộ môi trường và model quái của chapter) rồi mới rời trại. Quái xuất hiện mà chưa có model thì render tự nạp rồi thay hình tạm.
- Tranh truyện do vỏ trại tự chiếu (prologue lần đầu mở game, intro trước lượt đầu của chapter, outro khi về trại sau lần đầu thắng ải cuối), đánh dấu bằng `meta.markSeen`.
- Nhạc tự chọn theo `ctx.app.mode`, `runStart`, `roomEnter` phòng boss, không cần nối trong `src/game`.
- Cân bằng: `npx vitest run --config tools/balance/vitest.config.ts`, kết quả ở `tools/balance/report.txt`.

## Phase 5: co-op LAN

Hai đến bốn máy cùng Wi-Fi chơi chung một lượt. Máy chủ phòng (host, PlayerId 0) chạy World duy nhất, máy khách
không chạy sim mà soi gương trạng thái host gửi về. Không có server nào: hai máy trao "mã mời" (QR hoặc dán chuỗi)
rồi nối thẳng bằng WebRTC DataChannel.

```
 Khách: input -> InputCommand mỗi bước -> [cmds] ------------------------> Host: hàng lệnh của khách
                                                                              | mỗi bước lấy 1 lệnh
                                                                              v
 Khách: ClientSync.apply  <---- [snap: delta + sự kiện] 30 lần/giây ---- World.step(lệnh mọi người)
        applySnapshot vào World soi gương, prev = snapshot trước (nội suy),
        phát lại sự kiện của host qua bus của máy khách -> render, vfx, audio, ui như chơi đơn
```

Nguồn chuẩn, đọc trực tiếp trong code:

| Thứ | File |
|---|---|
| `CoopApi`, `CoopState`, `LobbyMember`, `PeerLink`, `HostInvite`, `GuestAnswer`, `PLAYER_COLORS`, `MAX_PLAYERS` | `src/net/types.ts` |
| Tin nhắn host và khách, `WIRE_VERSION`, nén lệnh | `src/net/protocol.ts` |
| Nén snapshot thành delta, `applyDelta` | `src/net/delta.ts` |
| `HostSync` (hàng lệnh, gom sự kiện, gửi snapshot), `ClientSync` (nạp snapshot, nội suy, spawn giả) | `src/net/hostSync.ts`, `src/net/clientSync.ts` |
| Phiên co-op: sảnh, mời, vào phòng, ping, chuyển tin | `src/net/session.ts` |
| Mã mời (SDP tối giản, `NST1.` + base64url), WebRTC, cặp nối giả cho test | `src/net/sdpCodec.ts`, `src/net/signal.ts` |
| Vẽ và quét QR | `src/net/qr.ts` |
| Nối phiên với Game, host ở tab ẩn | `src/game/coopDriver.ts`, `src/game/game.ts` |
| Hồi sinh, hệ số quái theo số người, `removePlayer` | `src/sim/run/revive.ts`, `src/sim/run/run.ts`, `src/data/coop.ts` |
| Trường `PlayerEntity.reviveTicks`, sự kiện `revive` | `src/sim/core/entity.ts`, `src/sim/core/events.ts` |
| Vòng ấn màu dưới chân mỗi người chơi | `src/render/markers.ts`, `src/render/views/heroView.ts` |
| Sảnh co-op ở trại, bảng đồng đội, tên trên đầu, vòng hồi sinh | `src/ui/coop/**` |

Quy ước Phase 5:

- `ctx.localPlayer` là getter, đổi khi vào hoặc rời phòng. Không chép ra biến. Game dùng `game.localPlayer`, hằng `LOCAL_PLAYER` chỉ còn nghĩa "người chơi đơn và host".
- Luồng một lượt chơi chung: host bấm xuất chinh, gửi `prepare`, mọi máy nạp asset của ải rồi trả `ready` (kèm thưởng ngoài trận mới nhất), host gửi `begin`, dựng sân và gửi ngay snapshot đầy đủ. Sau đó mỗi 2 bước sim (30 lần mỗi giây) gửi delta kèm mọi sự kiện từ lần gửi trước. Khách nhận sự kiện sau khi đã nạp trạng thái, nên lúc listener chạy thì thực thể đã có trong world.
- Kênh tin cậy và đúng thứ tự, nên delta luôn áp lên đúng snapshot liền trước. Đường gửi nghẽn (hơn 512 KB chờ) thì hoãn snapshot, sự kiện được giữ để gửi kèm lần sau.
- Host lấy đúng một lệnh của mỗi khách cho mỗi bước. Thiếu thì lặp lệnh trước (bỏ lựa chọn phần thưởng), hàng dài quá 6 thì gộp lệnh cũ (giữ mọi lần bấm nút). Khách làm tròn số của lệnh tới 3 chữ số.
- Khách không tự chạy sim nên không có dự đoán: độ trễ thao tác của khách bằng một chiều mạng cộng tối đa một nhịp gửi (33 ms) cộng nội suy. Trong LAN khoảng 40 đến 70 ms.
- Phần thưởng trong lượt: mỗi người chọn bảng của riêng mình (đã có từ Phase 2), cửa mở khi mọi người còn sống chọn xong. Hết lượt: sự kiện `runEnd` tới mọi máy, mỗi máy ghi kết quả vào file lưu của chính nó (`meta.applyRunResult`), nên ai cũng nhận đủ vàng, tinh thể, đồ rơi của lượt.
- Hồi sinh: đồng đội đứng trong `COOP.reviveRadius` thì mỗi người nạp một tick tiến độ mỗi bước, đầy ở `COOP.reviveSec`. Dọn xong phòng thì người gục tự đứng dậy. Chỉ thua khi mọi người cùng gục. Quái có thêm `COOP.enemyHpPerExtraPlayer` máu và `COOP.enemyDamagePerExtraPlayer` sát thương cho mỗi người sau người đầu.
- Co-op không dừng được (`setPaused` bị bỏ qua), không chạy chậm (`timeScale` chỉ áp khi chơi đơn). Khách không xuất chinh và không chơi lại được, host làm cho cả phòng. Khách về trại giữa lượt là rời phòng; về sau màn kết quả thì vẫn ở phòng.
- Khách mất kết nối giữa lượt: host gọi `run.removePlayer`, lượt chạy tiếp. Host mất: khách về trại chơi đơn. Không vào được phòng đang trong lượt chơi.
- Trình duyệt dừng requestAnimationFrame ở tab ẩn. Host ở tab ẩn vẫn chạy sim theo nhịp tin lệnh của khách (`CoopDriver.hiddenTick`), hình không vẽ.
- Thử nhanh trên một máy: mở hai tab cùng địa chỉ dev, tab này tạo mời, tab kia dán mã. Lưu ý hai tab cùng origin dùng chung file lưu IndexedDB.

## Hồi máu tự nhiên

Một ải 10 phòng mà chỉ hồi 8% sau mỗi phòng và trông vào thẻ thì máu cạn dần tới boss. Ba nguồn hồi máu không cần thẻ,
số nằm ở `RECOVERY` (`src/data/recovery.ts`), sim đọc mỗi tick nên sửa trực tiếp được (bảng chỉnh số, nhóm `recovery`).

| Thứ | File |
|---|---|
| `RECOVERY` (hồi dần, nghỉ chân, Huyết Ảnh) | `src/data/recovery.ts` |
| `updateRecovery` (mỗi bước, gọi trong `World.step`), `beginCalm` (lúc dọn phòng), `onPlayerHurt` (trong `hitPlayer`), `rallyOnHit` (trong `hitEnemy`) | `src/sim/run/recovery.ts` |
| Trường mới: `PlayerEntity.rallyHp`, `rallyHoldTicks`, `regenDelayTicks`, `regenAcc`, `calmLeft`; snapshot bản 5 | `src/sim/core/entity.ts`, `snapshot.ts` |
| `HealEvent.source` (`kill`, `room`, `reward`, `regen`, `rally`), `healPlayer(world, p, amount, source)` | `src/sim/core/events.ts`, `src/sim/run/rewardOffer.ts` |
| Vệt Huyết Ảnh sọc đỏ trên thanh máu, ánh viền xanh khi hồi lẻ | `src/ui/statusPanel.ts`, `hud.css` |
| Gợi ý "Huyết Ảnh" ở ba lượt chơi đầu (`nst.rallyHintRuns` trong localStorage) | `src/ui/runHud.ts` |

Quy ước:

- Hồi dần chỉ chạy lúc đang đánh (và sân thử), sau `regenDelaySec` giây không mất máu. Lúc nghỉ chân (pha `reward`, `door`)
  chỉ có nghỉ chân, có trần mỗi phòng, để đứng chờ ở cửa không hồi đầy máu. Phòng kế là boss thì trần và tốc độ riêng.
- Huyết Ảnh chỉ lấy lại bằng đòn chủ động (`hitSpec.weight > 0`), vòng nguyên tố và độc không tính. `hp + rallyHp` luôn
  không vượt `maxHp` (kẹp lúc hồi và mỗi bước). Gục thì bỏ vệt.
- Máu là số nguyên: phần hồi lẻ dồn ở `regenAcc`, đủ 1 thì cộng và phát `heal` source `regen`.
- `heal` source `regen` và `rally` phát dày: vfx chỉ vài hạt nhỏ, âm thanh im, thanh máu không nháy mà ánh viền.

## Hiệu ứng giao diện (juice)

Bộ dùng chung ở `src/ui/juice/` (import từ `src/ui/juice`), dùng cho các khoảnh khắc thưởng:
có nhịp chuẩn bị (thu lại, rung, sáng dần) rồi mới bùng, bùng thì vượt quá rồi về, thứ càng hiếm càng nhiều lớp.
Màn mới cần "bùng" thì gọi công thức có sẵn, không tự chỉnh số hạt, để cả game cùng nhịp và bảng màu.

| Thứ | File |
|---|---|
| `punch`, `shake`, `slam`, `popIn`, `riseIn`, `countUp`, `floatText`, `flyTo` (bay biểu tượng về đích), `flashScreen`, `Sequence` (hẹn giờ và hoạt ảnh hủy được) | `src/ui/juice/motion.ts` |
| Hạt 2D trên canvas phủ toàn màn: `burst`, `burstAt`, `ring`, `ringAt` (tia lửa, đốm sáng, sao, mảnh, giọt mực) | `src/ui/juice/particles.ts` |
| Công thức theo khoảnh khắc: `fxUpgrade` (tick, milestone, max), `fxReveal` (theo độ hiếm), `fxStamp`, `fxUnlock`, `fxGain` | `src/ui/juice/fx.ts` |
| Hào quang độ hiếm cho ô đồ: `auraHtml(rarity, seed)` + lớp `AURA_HOST` trên ô chứa | `src/ui/juice/aura.ts`, `juice.css` |
| Vết mực văng, vệt cọ vẽ bằng thủ tục | `src/ui/juice/ink.ts` |
| Cut-in boss, tinh anh, nổi giận | `src/ui/cutIn.ts` (gọi từ `runHud.ts`) |
| Con dấu "Phòng Sạch" / "Hạ Tinh Anh" lúc dọn phòng | `src/ui/clearStamp.ts` (gọi từ `runHud.ts`) |
| Bảng phần thưởng: lá bay vào, chọn thì bùng, biểu tượng bay về nút danh sách | `src/ui/rewardPanel.ts`, `rewardFx.css` |
| Âm giao diện mới: `cutBoss`, `cutElite`, `stamp`, `star`, `revealEpic`, `revealLegend`, `upgrade`, `upgradeMax` | `src/audio/index.ts` (`playUi`), sinh bởi `tools/sfx/gen_sfx.py` |

Quy ước:

- Mọi hiệu ứng tự tắt khi người dùng xin giảm chuyển động hoặc trang thử ở `?still` (`reducedMotion()`).
- Hiệu ứng nhiều nhịp đi qua `Sequence` và hủy khi đóng màn, bấm bỏ qua hay vẽ lại, để không còn hạt bắn ra sau khi màn đã đóng.
- Chuyển động dùng thuộc tính rời `scale`, `rotate`, `translate` nên chồng được lên `transform` sẵn có của phần tử.
- Màn đã tự có hoạt ảnh phồng ô thì gọi `fxUpgrade(el, màu, bậc, false)` để chỉ thêm hạt và vòng sóng.
- Trang chạy nền (tab ẩn, khung xem trước bị ẩn) không vẽ khung: hoạt ảnh đứng ở thời điểm 0, hẹn giờ vẫn chạy. Đừng dựa vào hoạt ảnh `fill: forwards` để ẩn phần tử, gỡ lớp hiển thị bằng hẹn giờ.

## Ngoại hình theo trang bị

Model nhân vật cầm sẵn hai lưỡi liềm nên không thay hình vũ khí được. Thay vào đó, đồ đang mặc đổi màu và ánh sáng
của lưỡi, nhuộm phần vải đỏ của áo, đổi màu tóc theo mũ, thêm đai vải bay sau hông, bùa treo bên hông, dấu chân,
dấu ấn khi trúng đòn. Ánh sáng tăng theo độ hiếm và cấp nâng: mỗi cấp sáng thêm, qua mốc thì mở thêm hiệu ứng (bậc 1
đến 5), màn Trang bị cho biết mốc kế tiếp để người chơi có đích nâng cấp.

| Thứ | File |
|---|---|
| `HeroLook`, `lookFromSave`, `sanitizeLook`, `glowLevel`, `glowTier`, `nextGlowLevel`, `GLOW_TUNING`, bảng kiểu dáng từng món (`WEAPON_STYLE`, `ARMOR_STYLE`, `HELM_STYLE`, `GLOVE_STYLE`, `BOOT_STYLE`, `CHARM_STYLE`) | `src/data/gearLook.ts` |
| `PlayerEntity.look` (chỉ để trình bày, sim không đọc), `PlayerSlot.look`, snapshot bản 4 | `src/sim/core/entity.ts`, `scenario.ts`, `snapshot.ts` |
| Khách gửi `look` trong `hello`, `ready`, `profile` (giao thức bản 2), host làm sạch rồi đưa vào `slots` | `src/net/protocol.ts`, `src/net/session.ts`, `src/game/coopDriver.ts` |
| Model chia ba primitive: thân, hai lưỡi liềm, vầng trăng sau lưng | `tools/model/split_hero_parts.py`, `public/assets/hero/hero_fixed.glb` |
| Vật liệu riêng mỗi bản sao, plugin shader lưỡi (nhuộm, viền sáng, mạch sáng) và thân (nhuộm vải đỏ, màu tóc) | `src/render/hero/heroAsset.ts`, `gearShaders.ts` |
| `HeroGear`: áp look, chớp sáng khi đổi đồ, vị trí lưỡi, đai vải, bùa, dải quét theo lưỡi | `src/render/hero/gearView.ts`, `gearProps.ts` |
| `ViewApi.getGear` (tùy chọn) và `GearView` cho vfx | `src/game/context.ts`, `src/render/renderer.ts` |
| Vệt chém, tia trúng theo vũ khí (`FxCore.paletteOf`), quầng thêm ở bậc 5; hạt tỏa từ lưỡi, hạt bùa, dấu chân, dấu ấn găng, mảnh văng, bùng sáng khi đổi đồ | `src/vfx/core.ts`, `combatFx.ts`, `gearFx.ts` |
| Khối "Ánh khí" trong thẻ chi tiết món đồ | `src/ui/camp/equipment/glow.ts`, `glow.css` |

Quy ước:

- Thêm món trang bị mới thì thêm một dòng vào bảng kiểu dáng của ô đó (test `gearLook.test.ts` bắt thiếu).
- Bảng màu vệt chém của vũ khí là khóa trong `PALETTES` (`src/vfx/palettes.ts`). Huyết Nguyệt Thực luôn dùng `bloodMoon`.
- `HeroLook` không có khóa cho ô trống (không để `undefined`), để delta snapshot so sánh được và không gửi lại mỗi nhịp.
- Ở trại lửa game thay `look` bằng object mới mỗi khi file lưu đổi đồ hoặc cấp (`Game.refreshCampLook`). Render và vfx so bằng `lookKey`, khác thì áp lại và diễn chớp sáng.
- Vầng trăng đỏ sau lưng giữ vật liệu gốc dùng chung, không nhuộm theo áo, để nhân vật luôn nhận ra được.
- Thế nghỉ ở trại lửa giấu hai lưỡi sau lưng, nên đổi hoặc nâng vũ khí thì nhân vật đứng thế thủ `HERO_ANIM.showGuardSec` giây (`HeroAnimator.showGuard`) cho thấy lưỡi rồi mới về thế nghỉ.
- Chớp sáng lúc đổi đồ lấy màu của món vừa đổi (ưu tiên vũ khí), vfx đọc `look` mới thẳng từ sim vì render áp sau vfx trong cùng khung.
- Lưỡi liềm đổi màu bằng texture xám nhân màu, trục lưỡi trong shader lấy từ `BLADE_AXES` (thế nghỉ). Tách lại model thì chép số in ra từ script vào đó.

## Cập nhật bản deploy, FPS, điều khiển, tự đánh, giới thiệu boss

| Thứ | File |
|---|---|
| Service worker theo bảng băm từng tệp: tệp đổi nội dung thì lấy mới, tệp không đổi giữ trong bộ đệm | `public/sw.js` |
| Plugin build điền mã bản build và bảng băm vào `dist/sw.js`, ghi `dist/version.json` | `tools/build/swRevisions.mjs`, `vite.config.ts` |
| Đăng ký service worker, hỏi bản mới (mở lại game, quay lại tab, mỗi 5 phút), có bản mới thì đợi lúc ở trại lửa và không trong phòng co-op mới tải lại | `src/pwa/update.ts`, `src/main.ts` |
| Giới hạn khung hình (`Settings.fpsCap`: 0 theo màn hình, 60, 30) và đo tần số màn hình | `src/game/frameRate.ts`, `src/ui/camp/settings.ts` |
| Luật hủy đòn: skill cắt đánh thường bất kỳ lúc nào, đẩy cần sau `cancelFrom` là bỏ phần thu đòn (`canMoveCancel`), lướt thoát thế khựng sau `COMBAT.hurtDashCancelSec`, `MoveDef.attackCancelFrom`, `noMoveCancel` | `src/sim/player/actions.ts`, `playerSystem.ts`, `src/data/moves.ts` |
| Bot tự đánh (né telegraph, bẫy, đạn; chọn chiêu; tự chọn thưởng, ra cửa) và phần trộn với thao tác tay | `src/game/autoPilot.ts`, `src/game/autoPlay.ts`, `ctx.auto` (`AutoPlayApi`) |
| Nút Auto (biểu tượng, cạnh panel phòng, phím T) | `src/ui/autoButton.ts` |
| Camera giới thiệu boss (`BOSS_INTRO`), khung điện ảnh của camera (`CameraRig.setCinematic`), boss đứng yên `COMBAT.bossSpawnSec` | `src/game/bossIntro.ts`, `src/render/cameraRig.ts`, `src/sim/enemy/enemySystem.ts` |
| Chân dung Codex chụp từ model 3D trong game (`ENEMY_FRAMING`) | `src/render/dev/portraitEnemy.ts`, `tools/ui/capture_codex.py` |

Quy ước:

- Ảnh dùng trong biến CSS (`--nst-art-*`) phải là URL tuyệt đối (`new URL(..., document.baseURI)`). URL tương đối trong biến CSS được giải theo thư mục của tệp CSS ở bản build (`assets/`) và lỗi 404, bản dev không lộ lỗi này.
- `public/sw.js` phải giữ nguyên hai dòng có dấu `// nst:build` và `// nst:revs`, plugin dựa vào đó để điền số.
- Thử tự cập nhật: `npm run build`, `npm run preview`, mở trang, sửa code rồi build lại, quay lại tab (hoặc chờ 5 phút).
