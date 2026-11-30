    .intel_syntax noprefix

    .data
    .align 8
target:
    .quad 0
gadget:
    .quad 0
save_rbx:
    .quad 0
scgate:
    .quad 0
ssn_eax:
    .long 0
    .align 8

    .text
    .globl smap_set_invoke
    .globl smap_invoke
    .globl smap_set_ssn
    .globl smap_set_gate
    .globl smap_syscall

# rcx = ntdll Nt* stub, rdx = ntdll gadget (call rbx; ret)
smap_set_invoke:
    mov     qword ptr [rip + target], rcx
    mov     qword ptr [rip + gadget], rdx
    ret

# CALL into ntdll so CET/shadow stack stay consistent (SMap).
smap_invoke:
    mov     qword ptr [rip + save_rbx], rbx
    mov     rbx, qword ptr [rip + target]
    call    qword ptr [rip + gadget]
    mov     rbx, qword ptr [rip + save_rbx]
    ret

smap_set_ssn:
    mov     dword ptr [rip + ssn_eax], ecx
    ret

# rcx = ntdll `syscall; ret` (or 0 to use local syscall)
smap_set_gate:
    mov     qword ptr [rip + scgate], rcx
    ret

# SMap-style: SSN in eax, then JMP to ntdll's syscall so RIP is inside ntdll.
smap_syscall:
    mov     r10, rcx
    mov     eax, dword ptr [rip + ssn_eax]
    mov     r11, qword ptr [rip + scgate]
    test    r11, r11
    jz      smap_syscall_local
    jmp     r11
smap_syscall_local:
    syscall
    ret
