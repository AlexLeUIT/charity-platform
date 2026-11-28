// // const fs = require("fs");
// // const { ethers } = require("hardhat");

// // async function main() {

// //     const verifierAddr =
// //         "0x283CA81b32389698F8720c348cb7Fc1B913CA3e0";

// //     const proofData =
// //         JSON.parse(
// //             fs.readFileSync(
// //                 "../prover/proof.json",
// //                 "utf8"
// //             )
// //         );

// //     const root = proofData.root;
// //     const nullifier = proofData.nullifier;

// //     const proof =
// //         "0x" + proofData.proof;
    

// //     console.log(
// //         "proof bytes =",
// //         (proof.length - 2) / 2
// //     );

// //     console.log("root =", root);
// //     console.log("nullifier =", nullifier);

// //     const calldata =
// //         ethers.utils.hexConcat([
// //             ethers.utils.hexZeroPad(root, 32),
// //             ethers.utils.hexZeroPad(nullifier, 32),
// //             proof
// //         ]);

// //     const result =
// //         await ethers.provider.call({
// //             to: verifierAddr,
// //             data: calldata,
// //             gasLimit: 30000000
// //         });


// //     console.log("result =", result);


// //     // const gas =
// //     //     await ethers.provider.estimateGas({
// //     //         to: verifierAddr,
// //     //         data: calldata
// //     //     });

// //     // console.log(
// //     //     "Verifier gas =",
// //     //     gas.toString()
// //     // );


// //     try {
// //         const gas = await ethers.provider.estimateGas({
// //             to: verifierAddr,
// //             data: calldata
// //         });
// //         console.log("Estimated Verifier gas =", gas.toString());
// //     } catch (e) {
// //         console.error("Gas estimation failed. The contract likely reverted on-chain. Check if public inputs / proof are correctly formatted.");
// //     }
// // }

// // main().catch(console.error);










// // const fs = require("fs");
// // const { ethers } = require("hardhat");

// // async function main() {
// //     // 1. Địa chỉ contract Verifier của bạn
// //     const verifierAddr = "0x283CA81b32389698F8720c348cb7Fc1B913CA3e0";

// //     // 2. Đọc dữ liệu chứng cứ (proof) từ file JSON
// //     const proofData = JSON.parse(
// //         fs.readFileSync("../prover/proof.json", "utf8")
// //     );

// //     const root = proofData.root;
// //     const nullifier = proofData.nullifier;
// //     const proof = "0x" + proofData.proof;

// //     console.log("proof bytes =", (proof.length - 2) / 2);
// //     console.log("root =", root);
// //     console.log("nullifier =", nullifier);

// //     // ==========================================
// //     // PHẦN SỬA ĐỔI CHÍNH NẰM Ở ĐÂY
// //     // ==========================================
    
// //     // Khai báo Interface (giao diện) của hàm verify giống hệt trong Contract Solidity của bạn
// //     const verifierInterface = new ethers.utils.Interface([
// //         "function verify(bytes calldata proof, bytes32 root, bytes32 nullifier) external view returns (bool)"
// //     ]);

// //     // Ép kiểu/mã hóa calldata đúng chuẩn EVM thay vì dùng hexConcat thủ công
// //     const calldata = verifierInterface.encodeFunctionData("verify", [
// //         proof,      // bytes calldata proof
// //         nullifier,       // bytes32 root
// //         root   // bytes32 nullifier
// //     ]);

// //     // ==========================================

// //     // Tiến hành gọi thử (Tăng gasLimit lên cao vì Halo2 Verifier chạy cực kỳ tốn gas)
// //     try {
// //         const result = await ethers.provider.call({
// //             to: verifierAddr,
// //             data: calldata,
// //             gasLimit: 50000000 
// //         });

// //         // Giải mã kết quả trả về từ dạng byte sang dạng Boolean (true/false)
// //         const decodedResult = verifierInterface.decodeFunctionResult("verify", result);
// //         console.log("Kết quả xác thực (Verifier result) =", decodedResult[0]);

// //     } catch (e) {
// //         console.error("Lỗi khi call verify. Khả năng cao do Proof không hợp lệ hoặc Ganache bị hết Gas.");
// //     }

// //     // Tiến hành ước tính Gas tiêu tốn
// //     try {
// //         const gas = await ethers.provider.estimateGas({
// //             to: verifierAddr,
// //             data: calldata
// //         });
// //         console.log("Ước tính Verifier gas cần dùng =", gas.toString());
// //     } catch (e) {
// //         console.error("Ước tính Gas thất bại. Contract bị Revert.");
// //     }
// // }

// // main().catch(console.error);












// // const fs = require("fs");
// // const { ethers } = require("hardhat");

// // async function main() {
// //     // 1. Địa chỉ contract Verifier của bạn
// //     const verifierAddr = "0x166a6C2Fc60858136636b7B094Fbcd0d733F7648";

// //     // 2. Đọc dữ liệu chứng cứ (proof) từ file JSON
// //     const proofData = JSON.parse(
// //         fs.readFileSync("../prover/proof.json", "utf8")
// //     );

// //     const root = proofData.root;
// //     const nullifier = proofData.nullifier;
// //     const proof = "0x" + proofData.proof;

// //     console.log("proof bytes =", (proof.length - 2) / 2);
// //     console.log("root =", root);
// //     console.log("nullifier =", nullifier);

// //     // ==========================================
// //     // ĐOẠN ĐÃ ĐƯỢC SỬA LẠI ĐÚNG THỨ TỰ BIẾN
// //     // ==========================================
    
// //     // Khai báo đúng cấu trúc hàm trong Solidity
// //     const verifierInterface = new ethers.utils.Interface([
// //         "function verify(bytes calldata proof, bytes32 root, bytes32 nullifier) external view returns (bool)"
// //     ]);

// //     // TRUYỀN ĐÚNG THỨ TỰ: 1. proof -> 2. root -> 3. nullifier
// //     const calldata = verifierInterface.encodeFunctionData("verify", [
// //         proof,      // 1. proof
// //         nullifier,  // 2. nullifier (Public Input 0)
// //         root        // 3. root (Public Input 1)
// //     ]);

// //     // ==========================================

// //     // Tiến hành gọi thử
// //     try {
// //         const result = await ethers.provider.call({
// //             to: verifierAddr,
// //             data: calldata,
// //             gasLimit: 50000000 
// //         });

// //         // Giải mã kết quả trả về từ dạng byte sang dạng Boolean (true/false)
// //         const decodedResult = verifierInterface.decodeFunctionResult("verify", result);
// //         console.log("Kết quả xác thực (Verifier result) =", decodedResult[0]);

// //     } catch (e) {
// //         console.error("Lỗi khi call verify. Khả năng cao do Proof không hợp lệ với mạch Halo2 hoặc Ganache bị hết Gas.");
// //     }

// //     // Tiến hành ước tính Gas tiêu tốn
// //     try {
// //         const gas = await ethers.provider.estimateGas({
// //             to: verifierAddr,
// //             data: calldata
// //         });
// //         console.log("Ước tính Verifier gas cần dùng =", gas.toString());
// //     } catch (e) {
// //         console.error("Ước tính Gas thất bại. Contract bị Revert.");
// //     }
// // }

// // main().catch(console.error);






// // const fs = require("fs");
// // const { ethers } = require("hardhat");

// // // Hàm JavaScript hỗ trợ đảo ngược thứ tự byte (Little-Endian <=> Big-Endian)
// // function reverseBytes32(hexStr) {
// //     let cleanHex = hexStr.startsWith("0x") ? hexStr.slice(2) : hexStr;
// //     cleanHex = cleanHex.padStart(64, "0"); // Đảm bảo luôn đủ 32 bytes

// //     let bytesArray = [];
// //     for (let i = 0; i < cleanHex.length; i += 2) {
// //         bytesArray.push(cleanHex.slice(i, i + 2));
// //     }
// //     bytesArray.reverse();

// //     return "0x" + bytesArray.join("");
// // }

// // // Hàm chuẩn hóa chuỗi Hex về đúng định dạng chuẩn 32 bytes (64 ký tự) của EVM
// // function formatBytes32(hexStr) {
// //     let cleanHex = hexStr.startsWith("0x") ? hexStr.slice(2) : hexStr;
// //     cleanHex = cleanHex.padStart(64, "0");
// //     return "0x" + cleanHex;
// // }

// // async function main() {
// //     // Địa chỉ contract Verifier trên Ganache của bạn
// //     const verifierAddr = "0x166a6C2Fc60858136636b7B094Fbcd0d733F7648";

// //     // Đọc dữ liệu chứng cứ (proof) từ file JSON
// //     const proofData = JSON.parse(fs.readFileSync("../prover/proof.json", "utf8"));
    
// //     // Chuẩn hóa Public Inputs về đúng định dạng bytes32
// //     const nullifier = formatBytes32(proofData.nullifier);
// //     const root = formatBytes32(proofData.root);
    
// //     // Đảm bảo chuỗi proof không bị mất ký tự hex nào do định dạng file sinh ra
// //     let rawProof = proofData.proof.startsWith("0x") ? proofData.proof.slice(2) : proofData.proof;
// //     const proof = "0x" + rawProof;

// //     console.log("=== THÔNG TIN ĐẦU VÀO ĐÃ CHUẨN HÓA ===");
// //     console.log("Root (Format)      =", root);
// //     console.log("Nullifier (Format) =", nullifier);
// //     console.log("Độ dài chuỗi Proof =", rawProof.length / 2, "bytes");
// //     console.log("======================================\n");

// //     console.log("Đang deploy VerifierTestHelper...");
// //     const HelperFactory = await ethers.getContractFactory("VerifierTestHelper");
// //     const helper = await HelperFactory.deploy();
// //     await helper.deployed();
// //     console.log(`Helper đã sẵn sàng tại: ${helper.address}\n`);

// //     // Thực hiện đảo bytes bằng JS
// //     const revNullifier = reverseBytes32(nullifier);
// //     const revRoot = reverseBytes32(root);

// //     // Chuẩn bị 4 kịch bản quét cấu trúc đầu vào
// //     const cases = [
// //         { name: "Trường hợp 1: [Nullifier chuẩn, Root chuẩn]", p1: nullifier, p2: root },
// //         { name: "Trường hợp 2: [Root chuẩn, Nullifier chuẩn]", p1: root, p2: nullifier },
// //         { name: "Trường hợp 3: [Nullifier đảo, Root đảo]", p1: revNullifier, p2: revRoot },
// //         { name: "Trường hợp 4: [Root đảo, Nullifier đảo]", p1: revRoot, p2: revNullifier }
// //     ];

// //     console.log("🚀 Bắt đầu quét đơn lẻ từng tổ hợp cấu trúc dữ liệu...\n");

// //     for (let i = 0; i < cases.length; i++) {
// //         console.log(`Đang chạy kiểm tra ${cases[i].name}...`);
// //         try {
// //             // Gọi hàm verifySingleCase trên Helper
// //             const isValid = await helper.verifySingleCase(
// //                 verifierAddr, 
// //                 proof, 
// //                 cases[i].p1, 
// //                 cases[i].p2,
// //                 { gasLimit: 30000000 } // Thiết lập trần gas cao tránh lỗi out of gas giả lập
// //             );
            
// //             if (isValid) {
// //                 console.log(`\n🎉 THÀNH CÔNG RỰC RỠ TẠI: ${cases[i].name}\n`);
// //                 console.log("-> Hãy sử dụng chính xác thứ tự và định dạng byte này khi tích hợp mạch!");
// //                 return;
// //             } else {
// //                 console.log(`-> Trả về FALSE (Hàm chạy xong nhưng toán học không khớp).`);
// //             }
// //         } catch (error) {
// //             console.log(`-> Bị REVERT. Chi tiết lỗi: ${error.message.slice(0, 80)}...`);
// //         }
// //     }
    
// //     console.log("\n🔴 Đã quét hết cả 4 trường hợp nhưng tất cả đều trả về FALSE.");
// //     console.log("=> Gợi ý khắc phục: Kiểm tra xem tham số 'proof' trong file JSON của bạn đã bao gồm các điểm G1 (Commitments) chưa, hay chỉ có phần Scalars.");
// // }

// // main().catch(console.error);





// // Cai nay chay duoc
// // const fs = require("fs");
// // const path = require("path"); // Đảm bảo đã import module path ở đầu file
// // const { expect } = require("chai");
// // const { ethers } = require("hardhat");

// // describe("Kiểm tra ZK Proof Verification", function () {
// //   let halo2Verifier;
// //   let myZkApp;

// //   beforeEach(async function () {
// //     const Halo2Verifier = await ethers.getContractFactory("Halo2Verifier");
// //     halo2Verifier = await Halo2Verifier.deploy();
// //     await halo2Verifier.deployed(); 
// //     const verifierAddress = halo2Verifier.address; 

// //     const MyZkApp = await ethers.getContractFactory("MyZkApp");
// //     myZkApp = await MyZkApp.deploy(verifierAddress);
// //     await myZkApp.deployed();
// //   });

// //   it("Nên xác thực Proof thành công từ file JSON", async function () {
// //     // 🔴 Sử dụng path.join kết hợp __dirname để định vị chính xác file proof.json
// //     // __dirname là thư mục chứa file hiện tại (scripts/), đi lùi ra ngoài 1 bậc (..) rồi vào prover/
// //     const jsonPath = path.join(__dirname, "../../prover/proof.json"); 
    
// //     console.log("Đang đọc file proof tại đường dẫn:", jsonPath);
    
// //     const rawData = fs.readFileSync(jsonPath, "utf8");
// //     const proofData = JSON.parse(rawData);

// //     // Lấy chuỗi calldata (vì hàm generate_proof chuẩn hóa của chúng ta ở các bước trước 
// //     // đã đóng gói instances + proof thô vào chung trường "calldata" trong file JSON)
// //     let fullCalldata = proofData.calldata; 

// //     if (!fullCalldata.startsWith("0x")) {
// //         fullCalldata = "0x" + fullCalldata;
// //     }

// //     console.log("Đang gửi calldata đóng gói từ SDK lên On-chain...");

// //     // Gọi sang MyZkApp, kích hoạt fallback của Halo2Verifier
// //     const result = await myZkApp.verifyProof(fullCalldata);
    
// //     console.log(">> Kết quả xác thực proof thật:", result);
    
// //     // Nếu dữ liệu toán học trong mạch hoàn toàn chính xác, kết quả trả về PHẢI là true
// //     expect(result).to.equal(true);
// //   });
// // });




// const fs = require("fs");
// const path = require("path");
// const { ethers } = require("hardhat");

// async function main() {
//   // 🔴 THAY ĐỊA CHỈ MYZKAPP BẠN VỪA COPY Ở BƯỚC 1 VÀO ĐÂY
//   const MY_ZK_APP_ADDRESS = "0x776e007D32ea5de181A3AA22DD3B0b7C9F197Fe0"; 

//   console.log("=== KẾT NỐI ĐẾN CONTRACT TRÊN GANACHE ===");
  
//   // Kết nối vào contract đã deploy sẵn bằng địa chỉ
//   const myZkApp = await ethers.getContractAt("MyZkApp", MY_ZK_APP_ADDRESS);
//   console.log("Đã kết nối tới MyZkApp tại:", myZkApp.address);

//   // 1. Đọc file proof.json từ thư mục prover
//   const jsonPath = path.join(__dirname, "../../prover/proof.json"); 
//   console.log("Đang đọc dữ liệu từ:", jsonPath);
  
//   const rawData = fs.readFileSync(jsonPath, "utf8");
//   const proofData = JSON.parse(rawData);
//   let fullCalldata = proofData.calldata; 

//   if (!fullCalldata.startsWith("0x")) {
//       fullCalldata = "0x" + fullCalldata;
//   }

//   // 2. Thực hiện verify trực tiếp trên Blockchain thực tế
//   console.log("Đang gửi calldata lên On-chain để xác thực...");
//     //   const result = await myZkApp.verifyProof(fullCalldata);
//     // Tìm dòng gọi hàm verifyProof và sửa thành:
//     const result = await myZkApp.verifyProof(fullCalldata, {
//     gasLimit: 30000000 // Tăng lên 30 triệu gas (giới hạn block của Ethereum thường là 30M)
//     });
    
//     console.log(">> [KẾT QUẢ XÁC THỰC TRÊN GANACHE]:", result);
//     }

//     const gas = await myZkApp.estimateGas.verifyProof(fullCalldata);
//     console.log("Estimated gas:", gas.toString());

//     const result = await myZkApp.verifyProof(fullCalldata, {
//     gasLimit: gas.mul(2)
//     });



// main()
//   .then(() => process.exit(0))
//   .catch((error) => {
//     console.error(error);
//     process.exit(1);
//   });




const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");

async function main() {
  const MY_ZK_APP_ADDRESS = "0x776e007D32ea5de181A3AA22DD3B0b7C9F197Fe0";

  console.log("=== KẾT NỐI ĐẾN CONTRACT TRÊN GANACHE ===");

  const myZkApp = await ethers.getContractAt("MyZkApp", MY_ZK_APP_ADDRESS);
  console.log("Đã kết nối tới MyZkApp tại:", myZkApp.address);

  const jsonPath = path.join(__dirname, "../../prover/proof.json");
  console.log("Đang đọc dữ liệu từ:", jsonPath);

  const rawData = fs.readFileSync(jsonPath, "utf8");
  const proofData = JSON.parse(rawData);

  let fullCalldata = proofData.calldata;
  if (!fullCalldata.startsWith("0x")) {
    fullCalldata = "0x" + fullCalldata;
  }

  console.log("Đang gửi calldata lên On-chain...");

  // 🔥 1. estimate gas trước
  const gas = await myZkApp.estimateGas.verifyProof(fullCalldata);
  console.log("Estimated gas:", gas.toString());

  // 🔥 2. gọi thật
  const result = await myZkApp.verifyProof(fullCalldata, {
    gasLimit: gas.mul(2),
  });

  console.log(">> RESULT:", result);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });