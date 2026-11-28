// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract VerifierTestHelper {
    /**
     * @notice Bắn thẳng calldata nguyên bản từ Rust vào Yul Fallback
     * @param verifier Địa chỉ Halo2Verifier 
     * @param calldataPayload Khối chuỗi byte gộp tạo ra từ hàm encode_calldata
     */
    function verifyDirect(
        address verifier,
        bytes calldata calldataPayload
    ) external view returns (bool) {
        // Thực hiện cuộc gọi thô staticcall, truyền trực tiếp payload từ SDK sang
        (bool success, bytes memory returnData) = verifier.staticcall(calldataPayload);
        
        if (success && returnData.length >= 32) {
            return abi.decode(returnData, (bool));
        }
        return false;
    }
}