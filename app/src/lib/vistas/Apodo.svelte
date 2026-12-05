<script lang="ts">
  import { conEstilo } from '../perfil';

  // El apodo con su estilo de letra (perfil.ts). Los lectores de pantalla leen el apodo normal: las letras con estilo
  // son de otro alfabeto y se deletrearían.
  let { nombre, fuente }: { nombre: string; fuente?: string } = $props();
  const visto = $derived(conEstilo(nombre, fuente));
</script>

{#if visto === nombre}{nombre}{:else}<span aria-hidden="true">{visto}</span><span class="lector">{nombre}</span>{/if}

<style>
  .lector { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
