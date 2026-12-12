import math

import drona_scheduler

# GPU types from the site file (<site_dir>/<cluster>/slurm_gpu_types.json, see ../gpu_types.py):
# gives the partition (and for some GPUs the --constraint) of each type. Without it only --gres.
_gpu_types = drona_scheduler.load("gpu_types", "slurm")

# Memory per core when the form leaves memory empty. This profile knows nothing about the
# cluster's nodes, so it can't compute a share of the node; --mem=0 would ask Slurm for all
# the memory of each node. A cluster profile (clusters/<cluster>.py) can do better.
default_mem_per_core = 2


# default cluster check. There is no checking, it just creates placeholders for the values
# the researcher provided in the form
def cluster_slurm_checks(nodenum,tasknum,cpunum,totalmemnum,gpu,numgpunum,timestring,account,
        extra,drona_add_mapping,drona_add_message):

   drona_add_message("No matching cluster module. Cannot verify input, using researcher provided values","note")

   # --mem is per node; the form gives the total. Without a node count, all tasks may share one node.
   pernode = max(nodenum, 1)
   if totalmemnum == 0:
      cores_per_node = max(1, math.ceil(tasknum / pernode) * cpunum)
      memnum = cores_per_node * default_mem_per_core
   else:
      memnum = max(1, math.ceil(totalmemnum / pernode))
   partition=""
   if gpu != "" and gpu != "none":
       # "any": untyped GPU request
       partition="--gres=gpu:"+("" if gpu == "any" else gpu+":")+str(numgpunum)
       try:
          types = _gpu_types.read()
       except (OSError, ValueError, TypeError) as e:
          drona_add_message("Cannot read the GPU types of this cluster ("+str(e)+"); no partition set.","warning")
          types = []
       entry = None if gpu == "any" else _gpu_types.find(gpu, types)
       part = _gpu_types.any_gpu_partition(types) if gpu == "any" else _gpu_types.partition(entry)
       if part:
          partition = "--partition="+part+" "+partition
       constraint = ((entry or {}).get("constraints") or {}).get(str(numgpunum))
       if constraint:
          partition += " --constraint="+constraint
   drona_add_mapping("TASKS",str(tasknum))
   drona_add_mapping("NODES",str(nodenum))
   drona_add_mapping("CPUS",str(cpunum))
   drona_add_mapping("MEM",str(memnum)+"G")
   drona_add_mapping("TIME",f""+timestring+":00")
   # one "#SBATCH ..." line in the job script ([PARTITION]), as the other profiles write it
   drona_add_mapping("PARTITION","#SBATCH "+partition if partition else "")

   # combine the extra parameters with partition info and account
   if account != "":
      account="--account="+account
   if extra != "" or account != "":
      extra_all = "#SBATCH "+extra+" "+" "+account
      drona_add_mapping("EXTRA",extra_all)
   else:
      drona_add_mapping("EXTRA","")





