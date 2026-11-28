const assert = require("assert");

async function expectRevert(send, reason) {
    try {
        const tx = await send();
        await tx.wait();
    } catch (error) {
        assert.ok(String(error.message).includes(reason), `expected revert "${reason}", got: ${error.message}`);
        return;
    }
    assert.fail(`expected revert "${reason}"`);
}

const Role = { None: 0, Organization: 1, Commune: 2, Institution: 3 };

module.exports = { expectRevert, Role };
