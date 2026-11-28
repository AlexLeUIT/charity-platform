# charity-platform/ — Code nền tảng từ thiện

Phần chung dùng cho mọi loại chiến dịch; mỗi loại chiến dịch trong `campaigns/` chỉ chứa **cấu hình + quy tắc riêng**. Thiết kế:
`../../charity/design/`. Điểm xuất phát của phần chung: repo học bổng Mode B `../zk-halo2-onchain/` (kiểm proof trên chuỗi).

| Thư mục | Chứa gì |
|---|---|
| `circuits/` | Mạch Halo2 chung (`nf`, `slot`, `view`, `epoch`, `org`) |
| `prover/` · `prover-wasm/` | Prover native + bản WASM cho trình duyệt / máy tính bảng |
| `contracts/` | `Registry`, `DonationLedger`, `Slots`, `Disbursement`, `Halo2Verifier` |
| `backend/` | Backend chung, cấu trúc 4 tầng kiểu Love-Lawn |
| `admin-web/` | Trang của bên xác minh (xã / trường) và tổ chức |
| `client-web/` | Trang nhà tài trợ + người nhận |
| `public-web/` | Trang công khai, đọc thẳng blockchain |
| `shared/` | SRS ceremony (`kzg_bn254_*.srs`) |
| `campaigns/scholarship/` | Chiến dịch học bổng: trường xác minh, kỳ = học kỳ, sinh viên tự sinh proof trên trình duyệt |
| `campaigns/disaster-relief/` | Chiến dịch cứu trợ: xã xác minh, kỳ = đợt cứu trợ, thẻ QR + PIN trên máy tính bảng |
| `experiments/` | Dữ liệu thử + kết quả đo (định lượng, định tính) |

Hai repo học bổng `../zk-circuits-halo2-advanced/` và `../zk-halo2-onchain/` giữ nguyên: baseline để đo so sánh và nguồn code dùng lại.

Trạng thái *(19/11/2026, việc T1.5)*: **đã chép phần chung từ `zk-halo2-onchain` commit `74baa5f`** (`circuits`, `prover`, `prover-wasm`,
`contracts`, `shared` — SRS ceremony, tệp gốc workspace); `cargo test --release --workspace --locked` 9/9, hợp đồng 9 passing / 25 pending
(thiếu proof mẫu `experiments/results/quantitative/proofs_n*.json`, sẽ tạo lại ở T2.1). Đã chép thêm `backend`, `admin-web`, `client-web` (collection `charity_*`, CSDL mặc định `charity_platform*`); backend typecheck + `npm test`
81/81, `client-web` vitest 19/19, hai web build đạt; luồng CLI `FULL_FLOW_TEST.md` mục 4 → 12 đạt 15/15 và luồng web `check-student-flow` đạt
⇒ **học bổng chạy được trên nền tảng mới** (việc T1.5 xong). Đã `git init` (commit đầu `b3882d3`).

Mạch chung *(việc T2.1, ✅ xong 26/11)*: `circuits/src/personalization.rs`, `recipient.rs`, `disbursement.rs`, `slot.rs` — tệp mới, nằm cạnh mạch học bổng
(`circuit.rs`, `commitment.rs` giữ nguyên tới khi backend chuyển sang mạch mới).
Mỗi lượt phát **bằng đúng** số được duyệt: commitment tính từ chính `amount` public, không cần range check (chốt 26/11, `../../charity/design/mach-chung.md` Q12).
Prover có thêm 5 mode `prove-disbursement`, `prove-slot`, `export-disbursement-verifier`, `export-slot-verifier`, `check-k-disbursement`; verifier
`contracts/contracts/DisbursementVerifier.sol` (23 152 B, 94,2 % EIP-170) và `SlotVerifier.sol` (19 990 B); `prover-wasm` có `prove_disbursement`.
Test: `contracts/test/SharedCircuitVerifiers.js` (proof thật native + WASM, dữ liệu ở `contracts/test/fixtures/`).

Hợp đồng sổ ghi *(việc T2.4 ✅ + T3.2 phần `payHousehold` ✅, 26/11)*: `contracts/contracts/Registry.sol` (ví nào của tổ chức / xã / cơ quan nhận),
`HouseholdRoots.sol` (xã công bố root + danh sách commitment, giữ lịch sử), `DonationLedger.sol` (lô khoản góp), `Disbursement.sol` (`payHousehold`:
gọi `DisbursementVerifier`, kiểm root hiện hành, `org` = người gửi đã đăng ký, chặn proof đã dùng, mức chặn lượt lặp `maxPerNullifier`, đếm độ phủ).
Người nhận trả lời mỗi lượt chuyển khoản **"Đã nhận"** (`confirmReceipt`) hoặc **"Chưa nhận"** (`disputePayout`) bằng proof của chính mạch phát, `org` =
`confirmTag(payoutId)` / `disputeTag(payoutId)` = `Poseidon(nhãn, địa chỉ hợp đồng, payoutId)` (hợp đồng `PoseidonT3.sol`, cùng Poseidon của mạch);
xã hoặc cơ quan quản lý xử lý khiếu nại bằng `resolveDispute`.
Không hợp đồng nào cầm tiền. Test: `contracts/test/{Registry,HouseholdRoots,DonationLedger,Disbursement,PoseidonT3,ShieldedPoolCanonical}.js` — `npm test`
75 passing / 25 pending; luồng CLI + web học bổng chạy lại đạt.
🔴 Verifier sinh bởi `snark-verifier` nhận cùng một proof khi cộng `r` vào một word hoặc thêm byte ở cuối. `Disbursement` chặn điều này;
`ShieldedPool.sol` (học bổng, chép từ `zk-halo2-onchain`) trước đó trả hai lần được qua `nullifier + r` — ✅ đã sửa ở đây, **chưa** sửa ở
`zk-halo2-onchain`.
✅ 28/11: các bên + người duyệt (cơ quan quản lý, xã, tổ chức), vân tay chuyển khoản, mã lô tiền góp và hash giấy tờ khiếu nại đều bằng Poseidon,
trang quản trị `/charity/*` trong `admin-web`, trang người nhận `/recipient` trong `client-web` (tạo proof bằng WASM trong trình duyệt), máy chủ trung
gian; luồng CLI và web chạy thật trên Ganache. Còn: tiền mặt, nhóm người nhận không dùng được web, cấp lại thẻ.
Trước đây: Việc đầu tiên: chốt mạch chung (public input của học bổng
`[root, nullifier, amount, recipient]` khác của từ thiện `[root, nf, amount, epoch, org]`).
