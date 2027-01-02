---
name: hrm-code
description: >-
  Quy tắc viết code cho hệ thống HRM trong repo này (monolith TypeScript gồm Express 5, Drizzle, PostgreSQL và React 19, module CORE, ATT, LVO, REC, AIE, AGT). Dùng skill này cho MỌI việc đụng tới code của dự án: thêm tính năng, sửa lỗi, tạo API, bảng dữ liệu, màn hình, form, phân quyền, chấm công, nghỉ phép, Onsite, tuyển dụng, kể cả khi người dùng chỉ nói "code tiếp", "làm màn X", "thêm chức năng Y", "fix bug", "implement F05", "BR-ATT-12" mà không nhắc tên skill. Giữ code clean, cấu trúc monolith, nghĩ trước khi code nhưng không nghĩ quá xa, và luôn đúng người dùng mục tiêu.
---

# HRM code

Mỗi thay đổi phải đúng nghiệp vụ trong `docs/`, đúng người sẽ dùng nó, và nhỏ nhất có thể. Đồ án này được chấm bằng việc nó chạy đúng nghiệp vụ và đọc hiểu được, không phải bằng độ tinh vi của kiến trúc.

## 1. Nghĩ trước khi code

Viết ra đúng 5 dòng này rồi mới sửa file. Không có 5 dòng là chưa hiểu việc; viết dài hơn 5 dòng là đang nghĩ quá xa.

```
Ai dùng:      vai trò, thiết bị, bao lâu dùng một lần
Spec:         mã F / BR / MSG / NTF trong docs (hoặc: chưa có, người dùng đã chốt là ...)
Thay đổi:     file nào, thay đổi nhỏ nhất đủ đúng spec
Dùng lại:     hàm / component đã có
Kiểm chứng:   test nào sẽ viết trước (mục 7), hoặc chạy gì để biết nó đúng
```

Đọc spec trước khi đoán. Tài liệu `.docx` trong `docs/` đọc qua `python -I -X utf8 .claude/skills/hrm-code/scripts/docx2txt.py docs <thư-mục-tạm>`. Thứ tự ưu tiên: tài liệu module (`CORE`, `ATT`, `LVO`, `REC`, `AIE`) > đề cương > "Tài liệu nghiệp vụ HRM" (chỉ để tham khảo ý tưởng, có quy định riêng của một công ty khác đã bị bỏ ở ATT v1.2).

Có điểm cần làm rõ, spec thiếu hoặc mâu thuẫn, hay chưa có thông tin: dừng lại hỏi người dùng rồi mới code phần đó, không tự chọn rồi báo sau (yêu cầu của chủ dự án). Lý do: một câu hỏi rẻ hơn nhiều so với sửa một quyết định nghiệp vụ sai.

- Tự tra trước: code, `docs/`, bảng "Quyết định khác với tài liệu" trong `README.md` và bộ nhớ dự án. Đã có câu trả lời thì không hỏi lại.
- Gom câu hỏi lại và dùng `AskUserQuestion`. Mỗi câu nêu chỗ chưa rõ, các lựa chọn và đề xuất của mình kèm lý do.
- Phần đã rõ và không phụ thuộc câu trả lời thì làm tiếp, chỉ chờ ở phần bị chặn.
- Chi tiết kỹ thuật không đổi nghiệp vụ hay điều người dùng thấy (tên biến, cách chia file) thì tự quyết theo quy ước trong skill này.

## 2. Không nghĩ quá xa

Lý do: mỗi lớp trừu tượng thừa làm người đọc đồ án phải hiểu thêm một thứ không phục vụ nghiệp vụ nào.

- Chỉ làm cái spec yêu cầu hôm nay. Không thêm cấu hình, tham số, tùy chọn "phòng khi sau này".
- Trùng 3 lần mới gộp. Hai đoạn giống nhau vẫn tốt hơn một abstraction đoán sai.
- Pattern phải chỉ ra được điểm biến thiên có thật trong spec (xem mục 4). Không chỉ ra được thì dùng hàm thường.
- Không microservice, không message queue, không DTO, không interface cho thứ chỉ có đúng một cài đặt và không vượt ranh giới module.
- Không xử lý lỗi cho tình huống không thể xảy ra. Kiểm tra ở biên hệ thống (request, file upload, GPS), tin dữ liệu nội bộ.
- Không thêm thư viện khi vài dòng code làm được. Thêm thư viện phải nói lý do.
- Ngoài phạm vi trong `docs` (lương, thuế, Workflow Builder, Rule Engine, multi-tenant, ca qua đêm...) thì không làm, kể cả khi dễ.

## 3. Cấu trúc monolith

Một repo, một process, một database. Môi trường production chỉ chạy `back-end`, Express phục vụ luôn bản build của `front-end`.

```
back-end/src/
  server.ts  app.ts  container.ts  seed-demo.ts
  shared/      db, clock, errors, http, audit, settings, files, scheduler, notifier, sequence, retry, request-bases
               events (Observer), state-machine, rules (Chain of Responsibility)
  shared/adapters/  mailer, geocoder, spreadsheet, object-store, llm, cv-reader
  modules/<core|att|lvo|rec|aie|home>/      MVC trong từng module (chủ dự án chốt 18/11/2026)
    index.ts            Facade: createXModule() dựng service, controller, router; trả { router, api, jobs, services }
    routes.ts           URL -> can(...) / upload -> hàm controller. Chỉ khai báo, không logic
    ports.ts            interface cho phụ thuộc ngược chiều
    controllers/<chủ-đề>.controller.ts  Controller: schema zod của request, đọc req, gọi service, trả JSON
    services/<chủ-đề>.service.ts        nghiệp vụ, nhận phụ thuộc qua factory
    models/schema.ts                    bảng Drizzle do module sở hữu
    models/<chủ-đề>.repo.ts             chỉ có truy vấn Drizzle
    models/policy.ts                    công thức và strategy, hàm thuần không đụng database
  modules/home/  tầng trên cùng, chỉ đọc qua api của các module, không có bảng
  View = front-end/src/modules/<module> (React)
back-end/drizzle/  migration sinh bằng npm run db:generate, không sửa tay và không xóa
back-end/test/     test nghiệp vụ, chạy được trên PGlite và PostgreSQL thật
front-end/src/
  components/ui/         shadcn, không sửa tay trừ khi cần
  components/data/       page, table, form dùng chung
  components/shell/      khung ứng dụng và menu theo quyền
  lib/                   api, auth, hooks, format, labels
  modules/<core|att|lvo|rec|home>/  màn hình theo module
```

Ranh giới module là quy tắc quan trọng nhất của monolith này, vì nó giữ code dễ tìm khi có 50+ tính năng:

- Phụ thuộc chỉ đi một chiều: `shared ← core ← att ← lvo`, `core ← rec`, `home` đọc từ tất cả. Không import ngược và không import vòng.
- Module chỉ đọc/ghi bảng của mình. Cần dữ liệu module khác thì dùng `api` mà module đó công khai.
- Cần gọi ngược chiều: truy vấn thì khai báo port (`attendance`, `absence`, `location`) và để `container.ts` nối; báo sự kiện thì dùng `events.emit`.
- Truy vấn database chỉ nằm trong `*.repo.ts`.

Bên trong module, chiều gọi là `routes.ts` → `controllers/` → `services/` → `models/`:

- Controller không import `*.repo.ts`; cần dữ liệu thì thêm hàm vào service, kể cả hàm chỉ chuyển tiếp.
- Service và model không import `express`, không đọc `req`/`res`. Model không import service, kể cả kiểu: kiểu dùng chung đặt ở `models/`.
- Mỗi controller ứng với một service cùng tên; service quá 300 dòng thì tách theo việc và ghép lại ở `index.ts`. Thêm chức năng: schema + hàm ở controller, nghiệp vụ ở service, một dòng ở `routes.ts`.
- Middleware chung (`session`, `requireLogin`, `can`) ở `core/controllers/middleware.ts`, module khác lấy qua `core/index.ts`.

## 4. SOLID và design pattern

| Nguyên tắc | Áp dụng trong repo |
| --- | --- |
| Single Responsibility | Route chỉ lo HTTP, service chỉ lo nghiệp vụ, repo chỉ lo SQL, policy chỉ lo công thức |
| Open/Closed | Thêm cách cấp phép, nguồn chấm công, hành động trạng thái bằng cách thêm một mục vào bảng strategy, không sửa nhánh `if` |
| Liskov | Mọi cài đặt của một strategy hoặc adapter nhận cùng tham số, trả cùng dạng, gọi lẫn nhau không cần biết loại |
| Interface Segregation | Port chỉ có đúng các hàm bên dùng cần; `api` của module không lộ repo |
| Dependency Inversion | Service nhận phụ thuộc qua factory. Bên cấp thấp hơn (`core`) khai báo port, bên cấp cao (`att`) cài đặt, `container.ts` nối |

Chỉ dùng pattern khi đúng vấn đề của nó:

| Pattern | Vấn đề có thật | Ở đâu |
| --- | --- | --- |
| Layered, Repository | SQL lẫn nghiệp vụ | Mọi module |
| Composition Root, Dependency Injection | Nối module không tạo phụ thuộc vòng | `container.ts`, `createXService(deps)` |
| Facade | Module khác không biết cấu trúc bên trong | `modules/<x>/index.ts` |
| Port & Adapter | Đổi SMTP, dịch vụ bản đồ, Excel không đụng nghiệp vụ | `shared/adapters/` |
| Observer | Đơn nghỉ được duyệt thì ATT tính lại công, LVO không cần biết ATT làm gì | `shared/events.ts` |
| State Machine | Các bảng "chuyển trạng thái" trong spec | `shared/state-machine.ts` |
| Template Method | Mọi loại đơn cùng khung gửi và duyệt, khác nhau vài bước | `core/services/approval.ts` (`submit`, `approve`...) |
| Registry | Thêm loại đơn chỉ khai báo một chỗ, front-end đọc chung qua `@request-bases` | `shared/request-bases.ts` |
| Transactional Outbox | Email không mất khi gửi lỗi, không gửi khi transaction rollback | `shared/notifier.ts`, `afterCommit` trong `shared/db.ts` |
| Decorator | Thử lại có chờ khi gọi dịch vụ ngoài hay lỗi tạm thời | `shared/retry.ts` |
| Strategy | Cách cấp phép, cách tính OT, chế độ làm việc, nguồn chấm công | `policy.ts` |
| Chain of Responsibility | Chuỗi điều kiện có thứ tự, dừng ở lỗi đầu tiên (GPS, đơn nghỉ) | `shared/rules.ts` |

Không tiêm những thứ ổn định và chỉ có một cài đặt: `clock`, `errors`, `db`, `audit`, `settings` import thẳng; repo trong cùng module cũng import thẳng. DIP áp dụng ở chỗ dễ thay đổi và chỗ vượt ranh giới module.

## 5. Quy ước code

**Back-end**

- Controller mỏng, nghiệp vụ nằm ở service. `controller()` trong `shared/http.ts` gán sẵn kiểu `req`, `res`:

  ```ts
  // controllers/request.controller.ts
  export function createRequestController({ ot }: Deps) {
    return controller({
      async createOt(req, res) {
        res.status(201).json(await ot.create(req.user, parse(otSchema, req.body)));
      },
    });
  }
  // routes.ts
  router.post('/att/ot', can('att.ot', 'create'), c.request.createOt);
  ```

  `req.params.x` trong controller có kiểu `string | string[]`: dùng `idParam(req)` hoặc `parse(schema, req.params.x)`.

- Service viết dạng factory, không dùng class:

  ```js
  export function createOtService({ events, notifier }) {
    function create(actor, data) { /* ... */ }
    return { create };
  }
  ```

- Hàm service nhận `actor` làm tham số đầu, async. Mọi ghi nhiều bảng bọc trong `tx()`; repo gọi `db()` nên tự chạy đúng transaction. Event chạy tuần tự trong cùng transaction, nên handler lỗi là rollback cả thao tác.
- Node chạy thẳng TypeScript: import ghi đuôi `.ts`, import kiểu dùng `import type`, không dùng `enum` hay parameter property.
- Đổi schema thì sửa `schema.ts` rồi `npm run db:generate`. Migration đã áp dụng là lịch sử, không sửa, không xóa, không gộp.
- Vi phạm nghiệp vụ: `fail('MSG-ATT-04', 'nội dung')`, nội dung lấy nguyên văn từ bảng Thông báo lỗi của spec. BR không có MSG thì viết câu tiếng Việt nêu rõ cách khắc phục.
- Kiểm tra phạm vi dữ liệu trong hàm nghiệp vụ bằng `assertInScope` / `scopeSql`, không chỉ ở route.
- Giờ lấy từ `shared/clock.ts`. Không dùng `new Date()` cho nghiệp vụ, để test đặt được giờ.
- Thao tác được liệt kê ở mục 8.3 của module phải ghi `audit()`. Sự kiện ở mục 8.2 phải gọi `notifier` đúng mã NTF.
- Trạng thái nào có bảng chuyển trạng thái trong spec thì đi qua state machine, không so sánh chuỗi rải rác.
- Ngày là chuỗi `YYYY-MM-DD`, thời điểm là `YYYY-MM-DD HH:mm:ss` theo giờ Việt Nam.
- Comment chỉ để ghi lý do hoặc mã BR. Không comment lại điều code đã nói.
- Đặt tên theo nghiệp vụ tiếng Anh, thống nhất với thuật ngữ: `shift`, `dayTemplate`, `scheduleTemplate`, `punch`, `override`, `period`.

**Front-end**

- Component giao diện lấy từ shadcn: `cd front-end && npx shadcn@latest add <tên> -y`. Tự viết chỉ khi shadcn không có (ma trận phân ca, dải công, Kanban).
- Tách trang (lấy dữ liệu, điều phối) khỏi component hiển thị (nhận props). Logic dùng lại đặt trong custom hook, không sao chép giữa các trang.
- Đọc qua `useFetch`, ghi qua `useAction` trong `lib/hooks.ts`, không `fetch` rời. Nhãn trạng thái nằm một chỗ ở `lib/labels.ts`.
- Form dùng `FormDialog` với mảng `fields`, bảng dùng `DataTable`, trạng thái dùng `StatusBadge`. Thêm nhu cầu vào các component này thay vì sao chép.
- Mỗi màn có đủ trạng thái đang tải, rỗng, lỗi. Lỗi nghiệp vụ hiện đúng `message` từ API.

## 6. Luôn đúng đối tượng

Đối tượng của hệ thống là doanh nghiệp vừa và nhỏ tại Việt Nam, không phải developer và không phải tập đoàn. Trước khi dựng màn hình, trả lời: người này mở màn này để làm việc gì, và việc đó có cách một cú bấm không?

| Vai trò | Dùng thế nào | Hệ quả khi thiết kế |
| --- | --- | --- |
| HR | Cả ngày trên máy tính, dữ liệu dày | Bảng dày, lọc nhanh, thao tác hàng loạt, xuất Excel |
| Manager | Vài lần mỗi ngày, xen giữa việc khác | Việc chính là duyệt: hàng đợi lên đầu, duyệt một cú bấm, đủ ngữ cảnh ngay tại chỗ |
| Ban giám đốc | Vài lần mỗi tuần, cả máy tính và điện thoại | Mở lên là số liệu toàn công ty và việc chờ duyệt; xem được mọi dữ liệu nhưng không có nút sửa. Thêm dữ liệu nhạy cảm thì dùng `seesEverything`, không so vai trò HR |
| Employee | Vài chục giây, thường trên điện thoại | Chấm công và xem công ngay trang đầu, nút lớn, không cần đào menu |
| Người phỏng vấn (nhân viên được phân vào vòng, không phải vai trò) | Thỉnh thoảng | Chỉ thấy lịch được phân công và phiếu đánh giá; không thấy điểm AI, đánh giá người khác |
| System Admin | Hiếm khi | Toàn quyền hệ thống, khóa cứng (chốt 13/12/2026): thấy và làm mọi việc như HR; kiểm tra việc của HR bằng `actsAsHr`, không so vai trò HR. Màn hình chính vẫn là tài khoản, vai trò, cấu hình |

- Giao diện tiếng Việt có dấu, dùng từ của HR (bảng công, phép năm, kỳ công, ca), không dùng từ kỹ thuật ("record", "entity", "submit"). Lỗi nói điều gì sai và phải làm gì.
- Menu theo vai trò: quyền nào không có thì mục đó không xuất hiện, không hiện rồi báo lỗi.
- Ẩn trên giao diện chưa đủ. Phần dữ liệu nhạy cảm (CCCD, lý do nghỉ, liên hệ ứng viên) phải bị cắt ngay ở API.
- Thao tác người dùng thường làm trên điện thoại (chấm công, GPS, xem lịch) phải kiểm tra ở chiều rộng 390px.

Trước khi làm giao diện, đọc `DESIGN.md` ở gốc repo. Đó là bản chốt rút từ skill `ui-ux-pro-max` (style Minimalism & Swiss, palette Professional blue, mật độ dày). Khi cần tra quy tắc UX cụ thể, dùng skill `ui-ux-pro-max` (`.claude/skills/ui-ux-pro-max`, ví dụ `python -X utf8 .claude/skills/ui-ux-pro-max/scripts/search.py "focus modal" --domain ux`) và đọc `references/quick-reference.md` của skill đó. Kết quả tra là gợi ý, DESIGN.md là bản chốt.

## 7. TDD và tiết kiệm quota

Mục đích: bắt lỗi nghiệp vụ sớm với chi phí thấp nhất, và không đốt quota vào việc đọc, chạy, kể lể thừa.

**Khi nào viết test trước (Red → Green → Refactor)**

- Có: BR có công thức hoặc nhánh chặn, hàm trong `policy.ts`, state machine, `assertInScope`/`scopeSql`, sửa bug.
- Không: màn hình front-end (kiểm bằng build và bấm thử, mục 8), migration, seed, `routes.ts`, nối `container.ts`. Viết test cho các phần này là tốn mà không bắt được lỗi nghiệp vụ.

**Vòng lặp, mỗi lần một hành vi nhỏ**

1. Red: viết MỘT test trong `back-end/test/`, chạy riêng test đó, xác nhận fail đúng lý do (kiểm đúng mã `MSG-...` hoặc giá trị, không phải lỗi import hay cú pháp).
2. Green: code ít nhất có thể cho test qua. Chạy lại test đó.
3. Refactor: chỉ khi đang xanh, giữ trong phạm vi mục 2. Chạy lại file test của module.
4. Sang hành vi kế tiếp. Không viết nhiều test cùng lúc.

Quy tắc test: kiểm hành vi nhìn từ ngoài (kết quả, mã lỗi, trạng thái), không kiểm cách cài đặt. Đặt giờ bằng `shared/clock.ts`, không dùng giờ thật. Hàm thuần ở `policy.ts` test trực tiếp không cần database; service test trên PGlite. Dữ liệu test tự dựng trong từng test, không dùng dữ liệu `seed-demo.ts`. Test sai thì nói rõ vì sao rồi mới sửa test; không sửa test hay nới điều kiện chỉ để cho qua. Sửa bug: viết test tái hiện (phải fail) trước rồi mới sửa.

**Tiết kiệm quota**

- Spec: chuyển `.docx` sang text một lần vào thư mục tạm, lần sau dùng lại bản đã chuyển nếu còn. Chỉ `grep` đúng mã F/BR/MSG/NTF cần rồi đọc đoạn quanh nó, không đọc cả tài liệu.
- Code: dùng grep/glob tìm đúng chỗ, đọc đúng đoạn cần (offset/limit). Không đọc lại file vừa đọc hoặc vừa sửa.
- Test trong vòng lặp: chỉ chạy một test hoặc một file test (lấy cú pháp từ `back-end/package.json` một lần). `npm run typecheck && npm test` đầy đủ và `npm run build` chỉ chạy một lần ở mục 8.
- Output: lọc ngắn (ví dụ `| tail -30`), không in log đầy đủ khi test qua.
- Gom lệnh độc lập vào cùng một lượt gọi công cụ. Không gọi công cụ chỉ để xác nhận điều đã hiển nhiên.
- Một test vẫn fail sau 3 lần sửa: dừng, nói nghi ngờ nguyên nhân và hỏi người dùng, không đoán mò.
- Ảnh chụp giao diện: chỉ chụp màn hình vừa đổi, ở 1440px và 390px.
- Lời lẽ: không kể từng bước, không nhắc lại code đã viết.

## 8. Xong nghĩa là gì

Chỉ báo xong khi đã làm hết, và nói thật cái nào chưa chạy được:

1. `cd back-end && npm run typecheck && npm test` xanh. Mỗi BR có công thức hoặc nhánh chặn có ít nhất một test.
2. `cd front-end && npm run build` qua, đã mở màn hình mới và bấm thử luồng chính đúng vai trò, ở cả 1440px và 390px.
3. Nhìn ảnh chụp, không chỉ đọc log: tràn ngang trong vùng cuộn và ngày hiển thị sai định dạng không tạo ra lỗi nào trong console.
4. Báo cáo cuối ngắn gọn (tối đa 8 dòng), ghi: mã F đã làm, điều người dùng đã chốt, phần lệch tài liệu (ghi vào bảng trong `README.md`), phần chưa làm kèm lý do.
