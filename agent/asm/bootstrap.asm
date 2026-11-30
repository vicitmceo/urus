; x64 bootstrap — MASM (MSVC ml64). RCX = iteration count.
.code
agent_spin PROC
    test    rcx, rcx
    jz      done
spin_loop:
    pause
    dec     rcx
    jnz     spin_loop
done:
    ret
agent_spin ENDP
END
