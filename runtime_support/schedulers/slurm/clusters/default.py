import math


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
   drona_add_mapping("TASKS",str(tasknum))
   drona_add_mapping("NODES",str(nodenum))
   drona_add_mapping("CPUS",str(cpunum))
   drona_add_mapping("MEM",str(memnum)+"G")
   drona_add_mapping("TIME",f""+timestring+":00")
   drona_add_mapping("PARTITION",f""+partition)

   # combine the extra parameters with partition info and account
   if account != "":
      account="--account="+account
   if extra != "" or account != "":
      extra_all = "#SBATCH "+extra+" "+" "+account
      drona_add_mapping("EXTRA",extra_all)
   else:
      drona_add_mapping("EXTRA","")





