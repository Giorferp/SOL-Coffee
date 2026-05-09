import struct
from solders.keypair import Keypair
from solders.pubkey import Pubkey

kp = Keypair()
msg = b"hello"
sig = kp.sign_message(msg)

num_signatures = 1
padding = 0
signature_offset = 16 + 32
signature_instruction_index = 0xffff
public_key_offset = 16
public_key_instruction_index = 0xffff
message_data_offset = 16 + 32 + 64
message_data_size = len(msg)
message_instruction_index = 0xffff

data = struct.pack(
    "<BBHHHHHHH",
    num_signatures,
    padding,
    signature_offset,
    signature_instruction_index,
    public_key_offset,
    public_key_instruction_index,
    message_data_offset,
    message_data_size,
    message_instruction_index
)
data += bytes(kp.pubkey())
data += bytes(sig)
data += msg

print(f"data len: {len(data)}")
print(f"msg offset: {message_data_offset}")
print(f"expected msg from data: {data[message_data_offset:]}")
