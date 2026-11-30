# x64 bootstrap — GAS (MinGW). Variable spin delay (RCX = iteration count).
    .text
    .globl agent_spin
agent_spin:
    test    %ecx, %ecx
    jz      1f
0:
    pause
    dec     %ecx
    jnz     0b
1:
    ret
